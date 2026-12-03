"""Complete-network physical feasibility validation and HiGHS LP bounds."""

from dataclasses import dataclass
from fractions import Fraction
from typing import Any

import numpy as np
from scipy.optimize import linprog

from .classifier import RoadAlgebraicInfo
from .equations import LinearSystem


@dataclass
class RoadPhysicalInfo:
    display_status: str  # "exact" | "bounded" | "unbounded" | "inconsistent"
    physical_validity: str  # "valid" | "negative_flow" | "over_capacity" | "infeasible"
    bounds: dict[str, Any] | None


def _clean_float(val: float) -> float:
    """Clean tiny solver floating-point noise near zero without altering real values."""
    if abs(val) < 1e-9:
        return 0.0
    return round(float(val), 6)


def evaluate_physical_and_lp_bounds(
    system: LinearSystem,
    system_status: str,
    road_info: dict[str, RoadAlgebraicInfo],
    compute_lp_bounds: bool = True,
) -> tuple[dict[str, RoadPhysicalInfo], str]:
    """
    Validate complete-network physical feasibility and compute HiGHS LP bounds
    for algebraically undetermined roads only.

    Exact Fraction RREF values are NEVER overwritten by HiGHS LP results.
    """
    num_vars = len(system.roads)
    results: dict[str, RoadPhysicalInfo] = {}

    # Handle inconsistent algebraic systems first
    if system_status == "inconsistent":
        for road in system.roads:
            validity = "infeasible"
            if road.measured_flow is not None:
                if road.measured_flow < 0:
                    validity = "negative_flow"
                elif road.capacity is not None and road.measured_flow > road.capacity:
                    validity = "over_capacity"
            results[road.id] = RoadPhysicalInfo(
                display_status="inconsistent",
                physical_validity=validity,
                bounds=None,
            )
        return results, "infeasible"

    # Step 1: Always check physical feasibility of every exact RREF road directly
    exact_violations: dict[str, str] = {}
    has_negative = False
    has_over_capacity = False
    for road in system.roads:
        info = road_info[road.id]
        if info.exact_value is not None:
            if info.exact_value < 0:
                exact_violations[road.id] = "negative_flow"
                has_negative = True
            elif road.capacity is not None and info.exact_value > road.capacity:
                exact_violations[road.id] = "over_capacity"
                has_over_capacity = True
            else:
                exact_violations[road.id] = "valid"

    # If unique (0 free vars) or LP disabled or 0 roads, return exact-based physical checks
    if system_status == "unique" or num_vars == 0 or not compute_lp_bounds:
        for road in system.roads:
            info = road_info[road.id]
            if info.algebraic_status == "exact":
                results[road.id] = RoadPhysicalInfo(
                    display_status="exact",
                    physical_validity=exact_violations[road.id],
                    bounds=None,
                )
            else:
                results[road.id] = RoadPhysicalInfo(
                    display_status="unbounded",
                    physical_validity="valid",
                    bounds=None,
                )
        if has_negative:
            overall = "negative_flow"
        elif has_over_capacity:
            overall = "over_capacity"
        else:
            overall = "valid"
        return results, overall

    # Step 2: Run complete-network HiGHS LP feasibility check across ALL equations and ALL bounds
    A_eq = np.array([[float(val) for val in row] for row in system.A], dtype=float)
    b_eq = np.array([float(val) for val in system.b], dtype=float)
    lp_bounds = [
        (0.0, float(road.capacity) if road.capacity is not None else None)
        for road in system.roads
    ]

    feas_res = linprog(
        c=np.zeros(num_vars, dtype=float),
        A_eq=A_eq if len(system.A) > 0 else None,
        b_eq=b_eq if len(system.b) > 0 else None,
        bounds=lp_bounds,
        method="highs",
    )

    if feas_res.status != 0 or has_negative or has_over_capacity:
        # Complete network has no physically feasible solution (0 <= x <= capacity)
        for road in system.roads:
            info = road_info[road.id]
            if info.algebraic_status == "exact":
                results[road.id] = RoadPhysicalInfo(
                    display_status="exact",
                    physical_validity=exact_violations[road.id],
                    bounds=None,
                )
            else:
                results[road.id] = RoadPhysicalInfo(
                    display_status="unbounded",
                    physical_validity="infeasible",
                    bounds=None,
                )
        if has_negative:
            overall = "negative_flow"
        elif has_over_capacity:
            overall = "over_capacity"
        else:
            overall = "infeasible"
        return results, overall

    # Step 3: Compute HiGHS min/max intervals ONLY for algebraically undetermined roads
    for col, road in enumerate(system.roads):
        info = road_info[road.id]
        if info.algebraic_status == "exact":
            results[road.id] = RoadPhysicalInfo(
                display_status="exact",
                physical_validity=exact_violations[road.id],
                bounds=None,
            )
            continue

        c_min = np.zeros(num_vars, dtype=float)
        c_min[col] = 1.0
        min_res = linprog(
            c=c_min,
            A_eq=A_eq if len(system.A) > 0 else None,
            b_eq=b_eq if len(system.b) > 0 else None,
            bounds=lp_bounds,
            method="highs",
        )

        c_max = np.zeros(num_vars, dtype=float)
        c_max[col] = -1.0
        max_res = linprog(
            c=c_max,
            A_eq=A_eq if len(system.A) > 0 else None,
            b_eq=b_eq if len(system.b) > 0 else None,
            bounds=lp_bounds,
            method="highs",
        )

        unbounded_low = min_res.status == 3
        unbounded_high = max_res.status == 3
        low = _clean_float(min_res.fun) if min_res.status == 0 else None
        high = _clean_float(-max_res.fun) if max_res.status == 0 else None

        if low is not None and high is not None and low > high and (low - high) < 1e-7:
            low = high

        is_bounded = (not unbounded_low) and (not unbounded_high) and (low is not None) and (high is not None)
        results[road.id] = RoadPhysicalInfo(
            display_status="bounded" if is_bounded else "unbounded",
            physical_validity="valid",
            bounds={
                "min": low,
                "max": high,
                "unboundedLow": unbounded_low,
                "unboundedHigh": unbounded_high,
                "method": "HiGHS LP (Physical Bounds)",
            },
        )

    if has_negative:
        overall = "negative_flow"
    elif has_over_capacity:
        overall = "over_capacity"
    else:
        overall = "valid"
    return results, overall
