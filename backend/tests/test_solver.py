"""Comprehensive unit and API tests for the FlowMatrix mathematical engine."""

from fractions import Fraction
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import analyze_network, create_app  # noqa: E402
from scenarios import SCENARIOS  # noqa: E402
from solver.equations import build_linear_system  # noqa: E402
from solver.rref import compute_exact_rref  # noqa: E402


def test_balanced_grid_unique_exact():
    res = analyze_network(SCENARIOS["balanced-grid"])
    summary = res["summary"]
    assert summary["systemStatus"] == "unique"
    assert summary["physicalStatus"] == "valid"
    assert summary["statusLabel"] == "Solved · Exact"
    assert summary["rank"] == 5
    assert summary["freeVariableCount"] == 0
    assert summary["measuredCount"] == 2
    assert summary["derivedExactCount"] == 3
    assert summary["observabilityPct"] == 100

    expected = {"R1": "180", "R2": "120", "R3": "60", "R4": "120", "R5": "180"}
    for r_id, val in expected.items():
        road = res["roads"][r_id]
        assert road["algebraicStatus"] == "exact"
        assert road["displayStatus"] == "exact"
        assert road["physicalValidity"] == "valid"
        assert road["exactValue"] == val
        assert road["bounds"] is None

    assert res["math"]["verification"]["verified"] is True
    assert res["math"]["verification"]["maxResidual"] == "0"
    assert res["advisor"] == []


def test_downtown_loop_partial_observability():
    res = analyze_network(SCENARIOS["downtown-loop"])
    summary = res["summary"]
    assert summary["systemStatus"] == "infinite"
    assert summary["physicalStatus"] == "valid"
    assert summary["rank"] == 4
    assert summary["freeVariableCount"] == 1
    assert summary["exactCount"] == 2
    assert summary["boundedCount"] == 3
    assert summary["observabilityPct"] == 40
    assert summary["statusLabel"] == "Partial · 2/5 Exact · 1 Free Var"

    assert res["roads"]["R1"]["provenance"] == "measured"
    assert res["roads"]["R1"]["algebraicStatus"] == "exact"
    assert res["roads"]["R1"]["exactValue"] == "150"

    assert res["roads"]["R2"]["provenance"] == "derived"
    assert res["roads"]["R2"]["algebraicStatus"] == "exact"
    assert res["roads"]["R2"]["exactValue"] == "90"

    expected_bounds = {
        "R3": (150.0, 220.0),
        "R4": (140.0, 210.0),
        "R5": (0.0, 70.0),
    }
    for r_id, (lo, hi) in expected_bounds.items():
        road = res["roads"][r_id]
        assert road["algebraicStatus"] == "undetermined"
        assert road["displayStatus"] == "bounded"
        assert road["exactValue"] is None
        assert road["bounds"]["min"] == pytest.approx(lo)
        assert road["bounds"]["max"] == pytest.approx(hi)
        assert road["bounds"]["method"] == "HiGHS LP (Physical Bounds)"

    assert res["math"]["verification"]["verified"] is True
    assert res["math"]["verification"]["maxResidual"] == "0"
    assert len(res["advisor"]) >= 1
    assert res["advisor"][0]["newlyResolvedCount"] == 3
    assert res["advisor"][0]["newObservabilityPct"] == 100


def test_faulty_counter_contradiction_certificate():
    scenario = SCENARIOS["faulty-counter"]
    res = analyze_network(scenario)
    summary = res["summary"]
    assert summary["systemStatus"] == "inconsistent"
    assert summary["physicalStatus"] == "infeasible"
    assert summary["statusLabel"] == "Inconsistent · Conflict Detected"
    assert res["math"]["verification"]["verified"] is False

    cert_out = res["math"]["contradiction"]
    assert cert_out is not None
    assert cert_out["rhsValue"] == "80"
    assert cert_out["latex"] == "0 = 80"
    assert "minimal" in cert_out["note"].lower()

    # Verify exact u^T A == 0 and u^T b == rhs != 0 from rref.py
    system = build_linear_system(scenario)
    rref_res = compute_exact_rref(system.A, system.b, len(system.roads), system.row_sources)
    assert not rref_res.is_consistent
    u = rref_res.contradiction.multipliers
    for col in range(len(system.roads)):
        assert sum(u[r] * system.A[r][col] for r in range(len(system.A))) == Fraction(0)
    assert sum(u[r] * system.b[r] for r in range(len(system.b))) == rref_res.contradiction.rhs_value
    assert rref_res.contradiction.rhs_value != Fraction(0)


def test_negative_flow_trap_exact_but_physically_invalid():
    res = analyze_network(SCENARIOS["negative-flow-trap"])
    summary = res["summary"]
    assert summary["systemStatus"] == "unique"
    assert summary["physicalStatus"] == "negative_flow"
    assert summary["statusLabel"] == "Physically Invalid · Negative Flow"
    assert res["math"]["verification"]["verified"] is True
    assert res["math"]["verification"]["maxResidual"] == "0"

    r2 = res["roads"]["R2"]
    assert r2["algebraicStatus"] == "exact"
    assert r2["displayStatus"] == "exact"
    assert r2["exactValue"] == "-20"
    assert r2["physicalValidity"] == "negative_flow"

    assert res["roads"]["R4"]["exactValue"] == "30"
    assert res["roads"]["R4"]["physicalValidity"] == "valid"
    assert res["roads"]["R5"]["exactValue"] == "50"
    assert res["roads"]["R5"]["physicalValidity"] == "valid"


def test_exact_over_capacity_detected_in_unique_system():
    payload = {
        "junctions": list(SCENARIOS["balanced-grid"]["junctions"]),
        "roads": [dict(r) for r in SCENARIOS["balanced-grid"]["roads"]],
    }
    payload["roads"][1]["capacity"] = "100"  # R2 exact value is 120 > 100
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "unique"
    assert res["summary"]["physicalStatus"] == "over_capacity"
    assert res["roads"]["R2"]["algebraicStatus"] == "exact"
    assert res["roads"]["R2"]["exactValue"] == "120"
    assert res["roads"]["R2"]["physicalValidity"] == "over_capacity"


def test_mixed_system_exact_violation_and_lp_infeasible_preserves_exact_fraction():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 100, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 50},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 50},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "120", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R3", "from": "J2", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R4", "from": "J3", "to": "J2", "measuredFlow": None, "capacity": None},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["summary"]["physicalStatus"] == "negative_flow"

    # R2 exact negative value from RREF must NOT be overwritten by LP
    assert res["roads"]["R2"]["algebraicStatus"] == "exact"
    assert res["roads"]["R2"]["exactValue"] == "-20"
    assert res["roads"]["R2"]["physicalValidity"] == "negative_flow"

    # Undetermined cycle roads fail complete-network LP feasibility
    assert res["roads"]["R3"]["algebraicStatus"] == "undetermined"
    assert res["roads"]["R3"]["physicalValidity"] == "infeasible"
    assert res["roads"]["R3"]["bounds"] is None


def test_algebraically_consistent_but_lp_infeasible():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 100, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 100},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": "40"},
            {"id": "R2", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": "40"},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["summary"]["physicalStatus"] == "infeasible"
    assert res["math"]["verification"]["verified"] is True
    assert res["roads"]["R1"]["physicalValidity"] == "infeasible"
    assert res["roads"]["R2"]["physicalValidity"] == "infeasible"
    assert res["roads"]["R1"]["bounds"] is None


def test_lp_pinning_does_not_promote_to_exact():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 0, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 0},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": None},
            {"id": "R2", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": None},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["summary"]["freeVariableCount"] == 1

    # Non-negativity pins both to [0, 0] in HiGHS, but RREF still has 1 free variable
    for r_id in ("R1", "R2"):
        road = res["roads"][r_id]
        assert road["algebraicStatus"] == "undetermined"
        assert road["exactValue"] is None
        assert road["displayStatus"] == "bounded"
        assert road["bounds"]["min"] == pytest.approx(0.0)
        assert road["bounds"]["max"] == pytest.approx(0.0)
        assert road["bounds"]["method"] == "HiGHS LP (Physical Bounds)"


def test_exact_rational_fraction_precision():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 160, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 160},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "160/3", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": None},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "unique"
    assert res["roads"]["R1"]["exactValue"] == "160/3"
    assert res["roads"]["R2"]["exactValue"] == "320/3"
    assert res["math"]["verification"]["maxResidual"] == "0"


def test_redundant_consistent_measurement():
    payload = {
        "junctions": list(SCENARIOS["balanced-grid"]["junctions"]),
        "roads": [dict(r) for r in SCENARIOS["balanced-grid"]["roads"]],
    }
    payload["roads"][1]["measuredFlow"] = "120"  # Redundant with J1=300 and R1=180
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "unique"
    assert res["summary"]["physicalStatus"] == "valid"
    assert res["math"]["verification"]["verified"] is True


def test_unbounded_uncapacitated_cycle():
    payload = {
        "junctions": list(SCENARIOS["downtown-loop"]["junctions"]),
        "roads": [dict(r) for r in SCENARIOS["downtown-loop"]["roads"]],
    }
    payload["roads"][2]["capacity"] = None  # Remove capacity on R3
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["roads"]["R1"]["displayStatus"] == "exact"
    assert res["roads"]["R2"]["displayStatus"] == "exact"
    for r_id in ("R3", "R4", "R5"):
        assert res["roads"][r_id]["displayStatus"] == "unbounded"
        assert res["roads"][r_id]["bounds"]["unboundedHigh"] is True


def test_empty_network_and_flask_endpoints():
    empty_res = analyze_network({"junctions": [], "roads": []})
    assert empty_res["summary"]["systemStatus"] == "unique"
    assert empty_res["summary"]["roadCount"] == 0

    app = create_app()
    client = app.test_client()

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.get_json()["status"] == "ok"

    scenarios_resp = client.get("/api/scenarios")
    assert scenarios_resp.status_code == 200
    assert len(scenarios_resp.get_json()["scenarios"]) == 4

    ok_resp = client.post("/api/analyze", json=SCENARIOS["balanced-grid"])
    assert ok_resp.status_code == 200
    assert ok_resp.get_json()["summary"]["systemStatus"] == "unique"

    bad_resp = client.post(
        "/api/analyze",
        json={"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": "J1", "to": "MISSING"}]},
    )
    assert bad_resp.status_code == 400
    assert "unknown junction" in bad_resp.get_json()["error"].lower()


def test_disconnected_network_components():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 100, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 100},
            {"id": "J3", "externalInflow": 80, "externalOutflow": 0},
            {"id": "J4", "externalInflow": 0, "externalOutflow": 80},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": None},
            {"id": "R2", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
            {"id": "R3", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["summary"]["physicalStatus"] == "valid"
    assert res["summary"]["rank"] == 2
    assert res["summary"]["freeVariableCount"] == 1
    assert res["math"]["verification"]["maxResidual"] == "0"

    assert res["roads"]["R1"]["algebraicStatus"] == "exact"
    assert res["roads"]["R1"]["exactValue"] == "100"
    for r_id in ("R2", "R3"):
        assert res["roads"][r_id]["algebraicStatus"] == "undetermined"
        assert res["roads"][r_id]["displayStatus"] == "bounded"
        assert res["roads"][r_id]["bounds"]["min"] == pytest.approx(0.0)
        assert res["roads"][r_id]["bounds"]["max"] == pytest.approx(80.0)


def test_multiple_free_variables_with_partially_observable_pivots():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 200, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 0},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 0},
            {"id": "J4", "externalInflow": 0, "externalOutflow": 200},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "80", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R3", "from": "J2", "to": "J4", "measuredFlow": None, "capacity": None},
            {"id": "R4", "from": "J2", "to": "J4", "measuredFlow": None, "capacity": None},
            {"id": "R5", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
            {"id": "R6", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
        ],
    }
    res = analyze_network(payload)
    summary = res["summary"]
    assert summary["systemStatus"] == "infinite"
    assert summary["rank"] == 4
    assert summary["freeVariableCount"] == 2
    assert summary["exactCount"] == 2
    assert summary["boundedCount"] == 4

    assert res["roads"]["R1"]["algebraicStatus"] == "exact"
    assert res["roads"]["R1"]["exactValue"] == "80"
    assert res["roads"]["R2"]["algebraicStatus"] == "exact"
    assert res["roads"]["R2"]["exactValue"] == "120"

    # Pivot roads R3 and R5 depend on free variables so they are undetermined, not exact
    assert res["roads"]["R3"]["isPivot"] is True
    assert res["roads"]["R3"]["algebraicStatus"] == "undetermined"
    assert res["roads"]["R3"]["exactValue"] is None
    assert "x_R4" in res["roads"]["R3"]["parametricExpr"]
    assert res["roads"]["R3"]["bounds"]["min"] == pytest.approx(0.0)
    assert res["roads"]["R3"]["bounds"]["max"] == pytest.approx(80.0)

    assert res["roads"]["R5"]["isPivot"] is True
    assert res["roads"]["R5"]["algebraicStatus"] == "undetermined"
    assert "x_R6" in res["roads"]["R5"]["parametricExpr"]
    assert res["roads"]["R5"]["bounds"]["min"] == pytest.approx(0.0)
    assert res["roads"]["R5"]["bounds"]["max"] == pytest.approx(120.0)


def test_zero_capacity_roads():
    # Case 1: Zero capacity on one parallel branch -> LP pins it to [0, 0], remaining undetermined algebraically
    feasible_payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 50, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 50},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": "0"},
            {"id": "R2", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": "100"},
        ],
    }
    res = analyze_network(feasible_payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["summary"]["physicalStatus"] == "valid"
    assert res["roads"]["R1"]["algebraicStatus"] == "undetermined"
    assert res["roads"]["R1"]["exactValue"] is None
    assert res["roads"]["R1"]["bounds"]["min"] == pytest.approx(0.0)
    assert res["roads"]["R1"]["bounds"]["max"] == pytest.approx(0.0)
    assert res["roads"]["R2"]["bounds"]["min"] == pytest.approx(50.0)
    assert res["roads"]["R2"]["bounds"]["max"] == pytest.approx(50.0)

    # Case 2: Exact positive flow forced through zero-capacity road -> over_capacity
    infeasible_payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 50, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 50},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": "0"},
        ],
    }
    res2 = analyze_network(infeasible_payload)
    assert res2["summary"]["systemStatus"] == "unique"
    assert res2["summary"]["physicalStatus"] == "over_capacity"
    assert res2["roads"]["R1"]["exactValue"] == "50"
    assert res2["roads"]["R1"]["physicalValidity"] == "over_capacity"


def test_missing_invalid_endpoints_and_malformed_inputs():
    app = create_app()
    client = app.test_client()

    invalid_payloads = [
        [1, 2, 3],  # Non-object JSON
        {"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": None, "to": "J1"}]},
        {"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": "J1", "to": ""}]},
        {"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": "J1", "to": "J99"}]},
        {"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": "J1", "to": "J1", "measuredFlow": "abc"}]},
        {"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": "J1", "to": "J1", "measuredFlow": "1/0"}]},
        {"junctions": [{"id": "J1"}], "roads": [{"id": "R1", "from": "J1", "to": "J1", "measuredFlow": True}]},
    ]
    for bad in invalid_payloads:
        resp = client.post("/api/analyze", json=bad)
        assert resp.status_code == 400
        assert "error" in resp.get_json()


def test_invalid_or_negative_capacities():
    app = create_app()
    client = app.test_client()

    for bad_cap in ("-10", -5, "bad", False):
        resp = client.post(
            "/api/analyze",
            json={
                "junctions": [{"id": "J1"}, {"id": "J2"}],
                "roads": [{"id": "R1", "from": "J1", "to": "J2", "capacity": bad_cap}],
            },
        )
        assert resp.status_code == 400
        assert "error" in resp.get_json()


def test_contradictory_boundary_measurements():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 100, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 150},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": None},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "inconsistent"
    assert res["summary"]["physicalStatus"] == "infeasible"
    cert = res["math"]["contradiction"]
    assert cert is not None
    assert cert["rhsValue"] == "50"
    assert cert["latex"] == "0 = 50"
    assert set(cert["participatingJunctionIds"]) == {"J1", "J2"}
    assert cert["participatingRoadIds"] == []


def test_exact_values_preserved_when_other_roads_make_lp_infeasible():
    payload = {
        "junctions": [
            {"id": "J1", "externalInflow": 60, "externalOutflow": 0},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 0},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 60},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": None, "capacity": "100"},
            {"id": "R2", "from": "J2", "to": "J3", "measuredFlow": None, "capacity": "20"},
            {"id": "R3", "from": "J2", "to": "J3", "measuredFlow": None, "capacity": "20"},
        ],
    }
    res = analyze_network(payload)
    assert res["summary"]["systemStatus"] == "infinite"
    assert res["summary"]["physicalStatus"] == "infeasible"

    # R1 is exact (60) and individually valid; LP infeasibility at R2+R3 <= 40 < 60 must not overwrite R1
    assert res["roads"]["R1"]["algebraicStatus"] == "exact"
    assert res["roads"]["R1"]["exactValue"] == "60"
    assert res["roads"]["R1"]["physicalValidity"] == "valid"

    for r_id in ("R2", "R3"):
        assert res["roads"][r_id]["algebraicStatus"] == "undetermined"
        assert res["roads"][r_id]["physicalValidity"] == "infeasible"
        assert res["roads"][r_id]["bounds"] is None


def test_multiple_valid_contradiction_certificate_supports():
    scenario = SCENARIOS["faulty-counter"]
    sys_a = build_linear_system(scenario)
    rref_a = compute_exact_rref(sys_a.A, sys_a.b, len(sys_a.roads), sys_a.row_sources)

    # Permute row order so J1 appears after J2, J3, J4 -> yields a different valid certificate support
    perm = [1, 2, 3, 4, 5, 0]
    A_b = [sys_a.A[i] for i in perm]
    b_b = [sys_a.b[i] for i in perm]
    src_b = [sys_a.row_sources[i] for i in perm]
    rref_b = compute_exact_rref(A_b, b_b, len(sys_a.roads), src_b)

    assert not rref_a.is_consistent and not rref_b.is_consistent
    cert_a = rref_a.contradiction
    cert_b = rref_b.contradiction
    assert set(cert_a.participating_junction_ids) != set(cert_b.participating_junction_ids)

    # Both certificates must rigorously satisfy u^T A == 0 and u^T b != 0
    for sys_A, sys_b, cert in ((sys_a.A, sys_a.b, cert_a), (A_b, b_b, cert_b)):
        u = cert.multipliers
        for col in range(len(sys_a.roads)):
            assert sum(u[r] * sys_A[r][col] for r in range(len(sys_A))) == Fraction(0)
        assert sum(u[r] * sys_b[r] for r in range(len(sys_b))) == cert.rhs_value
        assert cert.rhs_value != Fraction(0)

    # Disconnected double contradiction produces 2 contradiction certificates in RREFResult
    double_sys = build_linear_system(
        {
            "junctions": [
                {"id": "J1", "externalInflow": 100, "externalOutflow": 0},
                {"id": "J2", "externalInflow": 0, "externalOutflow": 120},
                {"id": "J3", "externalInflow": 50, "externalOutflow": 0},
                {"id": "J4", "externalInflow": 0, "externalOutflow": 80},
            ],
            "roads": [
                {"id": "R1", "from": "J1", "to": "J2"},
                {"id": "R2", "from": "J3", "to": "J4"},
            ],
        }
    )
    double_rref = compute_exact_rref(double_sys.A, double_sys.b, len(double_sys.roads), double_sys.row_sources)
    assert len(double_rref.contradictions) == 2


def test_api_contract_road_schema_for_all_scenarios():
    app = create_app()
    client = app.test_client()
    required_keys = {
        "algebraicStatus",
        "displayStatus",
        "exactValue",
        "parametricExpr",
        "bounds",
        "physicalValidity",
        "isPivot",
    }
    for scenario_id, scenario in SCENARIOS.items():
        resp = client.post("/api/analyze", json=scenario)
        assert resp.status_code == 200, scenario_id
        data = resp.get_json()
        for road in data["roads"].values():
            assert required_keys.issubset(road.keys())
            assert road["algebraicStatus"] in {"exact", "undetermined", "inconsistent"}
            assert road["displayStatus"] in {"exact", "bounded", "unbounded", "inconsistent"}
            assert road["physicalValidity"] in {"valid", "negative_flow", "over_capacity", "infeasible"}
            assert isinstance(road["isPivot"], bool)
            if road["bounds"] is not None:
                assert {"min", "max", "unboundedLow", "unboundedHigh", "method"} == set(road["bounds"].keys())
