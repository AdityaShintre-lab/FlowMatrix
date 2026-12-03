"""Classifies algebraic observability and verifies exact Ax - b residuals."""

from dataclasses import dataclass
from fractions import Fraction
from typing import Any

from .equations import LinearSystem, format_fraction
from .rref import RREFResult


@dataclass
class RoadAlgebraicInfo:
    road_id: str
    provenance: str  # "measured" | "derived"
    algebraic_status: str  # "exact" | "undetermined" | "inconsistent"
    exact_value: Fraction | None
    parametric_expr: str | None
    is_pivot: bool


def _format_parametric_expr(
    rhs: Fraction,
    free_terms: list[tuple[str, Fraction]],
) -> str:
    """Format x_pivot = rhs - sum(coeff * x_free) cleanly."""
    parts: list[str] = []
    if rhs != 0 or not free_terms:
        parts.append(format_fraction(rhs))

    for free_road_id, rref_coeff in free_terms:
        # Row is x_pivot + rref_coeff * x_free = rhs  =>  x_pivot = rhs - rref_coeff * x_free
        expr_coeff = -rref_coeff
        if expr_coeff == 0:
            continue
        abs_c = abs(expr_coeff)
        coeff_str = "" if abs_c == 1 else f"{format_fraction(abs_c)}*"
        term = f"{coeff_str}x_{free_road_id}"
        if not parts:
            parts.append(f"-{term}" if expr_coeff < 0 else term)
        else:
            sign = " - " if expr_coeff < 0 else " + "
            parts.append(f"{sign}{term}")

    return "".join(parts)


def classify_algebraic_state(
    system: LinearSystem,
    rref_res: RREFResult,
) -> tuple[str, dict[str, RoadAlgebraicInfo], dict[str, Any]]:
    """Determine system status, individual road algebraic observability, and exact residuals."""
    num_vars = len(system.roads)

    if not rref_res.is_consistent:
        system_status = "inconsistent"
    elif len(rref_res.free_cols) == 0:
        system_status = "unique"
    else:
        system_status = "infinite"

    road_info: dict[str, RoadAlgebraicInfo] = {}

    for col, road in enumerate(system.roads):
        provenance = "measured" if road.measured_flow is not None else "derived"
        is_pivot = col in rref_res.pivot_row_for_col

        if system_status == "inconsistent":
            road_info[road.id] = RoadAlgebraicInfo(
                road_id=road.id,
                provenance=provenance,
                algebraic_status="inconsistent",
                exact_value=None,
                parametric_expr=None,
                is_pivot=is_pivot,
            )
            continue

        if is_pivot:
            r = rref_res.pivot_row_for_col[col]
            rhs = rref_res.rref_matrix[r][num_vars]
            free_terms = [
                (system.roads[f].id, rref_res.rref_matrix[r][f])
                for f in rref_res.free_cols
                if rref_res.rref_matrix[r][f] != 0
            ]
            if not free_terms:
                road_info[road.id] = RoadAlgebraicInfo(
                    road_id=road.id,
                    provenance=provenance,
                    algebraic_status="exact",
                    exact_value=rhs,
                    parametric_expr=format_fraction(rhs),
                    is_pivot=True,
                )
            else:
                road_info[road.id] = RoadAlgebraicInfo(
                    road_id=road.id,
                    provenance=provenance,
                    algebraic_status="undetermined",
                    exact_value=None,
                    parametric_expr=_format_parametric_expr(rhs, free_terms),
                    is_pivot=True,
                )
        else:
            road_info[road.id] = RoadAlgebraicInfo(
                road_id=road.id,
                provenance=provenance,
                algebraic_status="undetermined",
                exact_value=None,
                parametric_expr=f"x_{road.id} (free)",
                is_pivot=False,
            )

    verification = _verify_equations(system, rref_res, system_status, road_info)
    return system_status, road_info, verification


def _verify_equations(
    system: LinearSystem,
    rref_res: RREFResult,
    system_status: str,
    road_info: dict[str, RoadAlgebraicInfo],
) -> dict[str, Any]:
    """Verify Ax - b using exact Fraction arithmetic."""
    num_vars = len(system.roads)

    if system_status == "inconsistent":
        cert = rref_res.contradiction
        return {
            "method": "Exact Fraction RREF Contradiction Check",
            "verified": False,
            "maxResidual": None,
            "note": (
                f"No solution x satisfies Ax = b; transformed identity row yields {cert.latex}."
                if cert is not None
                else "System is inconsistent."
            ),
            "equationResiduals": [],
        }

    # Build an exact Fraction solution witness x_witness:
    # free variables = 0, pivot variables = RREF RHS (exact variables retain their unique value).
    witness = [Fraction(0)] * num_vars
    for col, road in enumerate(system.roads):
        info = road_info[road.id]
        if info.exact_value is not None:
            witness[col] = info.exact_value
        elif info.is_pivot:
            r = rref_res.pivot_row_for_col[col]
            witness[col] = rref_res.rref_matrix[r][num_vars]

    equation_residuals: list[dict[str, Any]] = []
    max_abs_res = Fraction(0)
    for row_idx, row in enumerate(system.A):
        lhs_val = sum((row[c] * witness[c] for c in range(num_vars)), Fraction(0))
        res = lhs_val - system.b[row_idx]
        if abs(res) > max_abs_res:
            max_abs_res = abs(res)
        src = system.row_sources[row_idx]
        equation_residuals.append(
            {
                "sourceType": src["sourceType"],
                "sourceId": src["sourceId"],
                "residual": format_fraction(res),
                "satisfied": (res == 0),
            }
        )

    method_label = (
        "Exact Fraction Substitution"
        if system_status == "unique"
        else "Exact Fraction Substitution (Free Variables = 0 Witness)"
    )

    return {
        "method": method_label,
        "verified": (max_abs_res == 0),
        "maxResidual": format_fraction(max_abs_res),
        "note": "All conservation and measurement equations verified with exact rational arithmetic.",
        "equationResiduals": equation_residuals,
    }
