"""Sensor placement advisor ranking unmeasured roads by real RREF observability gain."""

from fractions import Fraction
from typing import Any

from .classifier import RoadAlgebraicInfo, classify_algebraic_state
from .equations import LinearSystem
from .rref import compute_exact_rref


def recommend_sensors(
    system: LinearSystem,
    system_status: str,
    road_info: dict[str, RoadAlgebraicInfo],
    limit: int = 3,
) -> list[dict[str, Any]]:
    """
    Rank unmeasured, algebraically undetermined roads by how many additional roads
    become uniquely determined (exact) in RREF when that road is measured.
    """
    if system_status != "infinite" or not system.roads:
        return []

    num_vars = len(system.roads)
    baseline_exact = {
        r_id for r_id, info in road_info.items() if info.algebraic_status == "exact"
    }

    candidates: list[tuple[int, int, dict[str, Any]]] = []
    for col, road in enumerate(system.roads):
        if road.measured_flow is not None:
            continue
        if road_info[road.id].algebraic_status == "exact":
            continue

        unit_row = [Fraction(1) if c == col else Fraction(0) for c in range(num_vars)]
        aug_A = system.A + [unit_row]
        aug_b = system.b + [Fraction(0)]
        aug_sources = system.row_sources + [
            {
                "sourceType": "measurement",
                "sourceId": road.id,
                "incidentRoadIds": [road.id],
                "latex": f"x_{{{road.id}}} = 0",
            }
        ]

        rref_res = compute_exact_rref(aug_A, aug_b, num_vars, aug_sources)
        _, new_info, _ = classify_algebraic_state(system, rref_res)

        new_exact_ids = [
            r.id for r in system.roads if new_info[r.id].algebraic_status == "exact"
        ]
        resolved_ids = [r_id for r_id in new_exact_ids if r_id not in baseline_exact]
        gain = len(resolved_ids)
        if gain > 0:
            pct = round(100 * len(new_exact_ids) / num_vars)
            candidates.append(
                (
                    gain,
                    -col,
                    {
                        "roadId": road.id,
                        "newlyResolvedCount": gain,
                        "newObservabilityPct": pct,
                        "resolvedRoadIds": resolved_ids,
                    },
                )
            )

    candidates.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in candidates[:limit]]
