"""Flask API and analysis orchestration for FlowMatrix."""

from typing import Any

from flask import Flask, jsonify, request
from flask_cors import CORS

from scenarios import SCENARIOS, list_scenarios
from solver.advisor import recommend_sensors
from solver.classifier import classify_algebraic_state
from solver.equations import build_linear_system, format_fraction
from solver.lp_bounds import evaluate_physical_and_lp_bounds
from solver.rref import compute_exact_rref


def _build_status_label(
    system_status: str,
    physical_status: str,
    exact_count: int,
    road_count: int,
    free_var_count: int,
) -> str:
    """Create a dynamic, truthful solver status label."""
    if system_status == "inconsistent":
        return "Inconsistent · Conflict Detected"
    if physical_status == "negative_flow":
        return "Physically Invalid · Negative Flow"
    if physical_status == "over_capacity":
        return "Physically Invalid · Over Capacity"
    if physical_status == "infeasible":
        return "Physically Invalid · Infeasible Constraints"
    if system_status == "unique":
        return "Solved · Exact"
    return f"Partial · {exact_count}/{road_count} Exact · {free_var_count} Free Var" + (
        "" if free_var_count == 1 else "s"
    )


def analyze_network(payload: dict[str, Any]) -> dict[str, Any]:
    """Run the full FlowMatrix exact RREF + HiGHS physical analysis pipeline."""
    if not isinstance(payload, dict):
        raise ValueError("Payload must be a JSON object.")
    options = payload.get("options") or {}
    if not isinstance(options, dict):
        raise ValueError("'options' must be an object.")
    compute_lp = bool(options.get("computeLpBounds", True))
    compute_advisor = bool(options.get("computeAdvisor", True))

    system = build_linear_system(payload)
    num_vars = len(system.roads)
    rref_res = compute_exact_rref(system.A, system.b, num_vars, system.row_sources)
    system_status, road_info, verification = classify_algebraic_state(system, rref_res)
    physical_info, physical_status = evaluate_physical_and_lp_bounds(
        system, system_status, road_info, compute_lp_bounds=compute_lp
    )

    roads_out: dict[str, Any] = {}
    measured_count = 0
    derived_exact_count = 0
    bounded_count = 0
    unbounded_count = 0
    exact_count = 0

    for road in system.roads:
        alg = road_info[road.id]
        phys = physical_info[road.id]
        if alg.provenance == "measured":
            measured_count += 1
        if alg.algebraic_status == "exact":
            exact_count += 1
            if alg.provenance == "derived":
                derived_exact_count += 1
        if phys.display_status == "bounded":
            bounded_count += 1
        elif phys.display_status == "unbounded":
            unbounded_count += 1

        roads_out[road.id] = {
            "id": road.id,
            "from": road.from_junction,
            "to": road.to_junction,
            "provenance": alg.provenance,
            "algebraicStatus": alg.algebraic_status,
            "displayStatus": phys.display_status,
            "physicalValidity": phys.physical_validity,
            "exactValue": format_fraction(alg.exact_value) if alg.exact_value is not None else None,
            "numericValue": float(alg.exact_value) if alg.exact_value is not None else None,
            "parametricExpr": alg.parametric_expr,
            "bounds": phys.bounds,
            "isPivot": alg.is_pivot,
            "capacity": format_fraction(road.capacity) if road.capacity is not None else None,
            "measuredFlow": format_fraction(road.measured_flow) if road.measured_flow is not None else None,
        }

    junctions_out: dict[str, Any] = {}
    conflict_junctions = (
        set(rref_res.contradiction.participating_junction_ids)
        if rref_res.contradiction is not None
        else set()
    )
    residual_by_junction = {
        item["sourceId"]: item["residual"]
        for item in verification.get("equationResiduals", [])
        if item.get("sourceType") == "junction"
    }
    for j in system.junctions:
        if system_status == "inconsistent":
            bal = "conflict" if j.id in conflict_junctions else "unsolved"
            res = None
        else:
            bal = "balanced"
            res = residual_by_junction.get(j.id, "0")
        junctions_out[j.id] = {
            "id": j.id,
            "balanceStatus": bal,
            "residual": res,
        }

    observability_pct = round(100 * exact_count / num_vars) if num_vars > 0 else 100
    free_road_ids = [system.roads[c].id for c in rref_res.free_cols]
    status_label = _build_status_label(
        system_status=system_status,
        physical_status=physical_status,
        exact_count=exact_count,
        road_count=num_vars,
        free_var_count=len(rref_res.free_cols),
    )

    contradiction_out = None
    if rref_res.contradiction is not None:
        cert = rref_res.contradiction
        contradiction_out = {
            "rowIndex": cert.row_index,
            "rhsValue": format_fraction(cert.rhs_value),
            "latex": cert.latex,
            "participatingJunctionIds": cert.participating_junction_ids,
            "participatingRoadIds": cert.participating_road_ids,
            "note": (
                "Valid RREF contradiction certificate; support reflects participating "
                "equations, not necessarily a minimal conflict or the faulty sensor."
            ),
        }

    advisor_out = (
        recommend_sensors(system, system_status, road_info)
        if compute_advisor
        else []
    )

    return {
        "summary": {
            "systemStatus": system_status,
            "statusLabel": status_label,
            "physicalStatus": physical_status,
            "junctionCount": len(system.junctions),
            "roadCount": num_vars,
            "measuredCount": measured_count,
            "derivedExactCount": derived_exact_count,
            "exactCount": exact_count,
            "boundedCount": bounded_count,
            "unboundedCount": unbounded_count,
            "observabilityPct": observability_pct,
            "rank": rref_res.rank,
            "freeVariableCount": len(rref_res.free_cols),
            "freeVariableRoadIds": free_road_ids,
        },
        "roads": roads_out,
        "junctions": junctions_out,
        "math": {
            "equations": system.equations_meta,
            "augmentedMatrix": {
                "columns": [r.id for r in system.roads] + ["RHS"],
                "pivotCols": rref_res.pivot_cols,
                "freeCols": rref_res.free_cols,
                "initialRows": rref_res.initial_rows_str,
                "rrefRows": rref_res.rref_rows_str,
            },
            "contradiction": contradiction_out,
            "verification": verification,
        },
        "advisor": advisor_out,
    }


def create_app() -> Flask:
    """Create and configure the FlowMatrix Flask application."""
    app = Flask(__name__)
    CORS(app)

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok", "solver": "fraction-rref+highs"})

    @app.get("/api/scenarios")
    def get_scenarios():
        return jsonify({"scenarios": list_scenarios()})

    @app.get("/api/scenarios/<scenario_id>")
    def get_scenario(scenario_id: str):
        scenario = SCENARIOS.get(scenario_id)
        if scenario is None:
            return jsonify({"error": f"Unknown scenario: {scenario_id}"}), 404
        return jsonify(scenario)

    @app.post("/api/analyze")
    def analyze():
        payload = request.get_json(silent=True)
        if payload is None:
            return jsonify({"error": "Request body must be valid JSON."}), 400
        try:
            result = analyze_network(payload)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        return jsonify(result)

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
