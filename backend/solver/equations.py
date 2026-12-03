"""Constructs exact Fraction conservation and measurement equations Ax = b."""

from dataclasses import dataclass
from fractions import Fraction
import math
from typing import Any


@dataclass(frozen=True)
class JunctionSpec:
    id: str
    external_inflow: Fraction
    external_outflow: Fraction


@dataclass(frozen=True)
class RoadSpec:
    id: str
    from_junction: str
    to_junction: str
    measured_flow: Fraction | None
    capacity: Fraction | None


@dataclass
class LinearSystem:
    junctions: list[JunctionSpec]
    roads: list[RoadSpec]
    road_index: dict[str, int]
    A: list[list[Fraction]]
    b: list[Fraction]
    row_sources: list[dict[str, Any]]
    equations_meta: list[dict[str, Any]]


def format_fraction(value: Fraction) -> str:
    """Format a Fraction as an integer or reduced p/q string."""
    if value.denominator == 1:
        return str(value.numerator)
    return f"{value.numerator}/{value.denominator}"


def parse_fraction(value: Any, field_name: str) -> Fraction:
    """Parse an int, finite float, or numeric/fraction string into an exact Fraction."""
    if isinstance(value, bool):
        raise ValueError(f"{field_name} must be numeric, not boolean.")
    if isinstance(value, Fraction):
        return value
    if isinstance(value, int):
        return Fraction(value)
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError(f"{field_name} must be finite.")
        return Fraction(str(value))
    if isinstance(value, str):
        cleaned = value.strip()
        if not cleaned:
            raise ValueError(f"{field_name} cannot be empty.")
        try:
            parsed = Fraction(cleaned)
        except (ValueError, ZeroDivisionError) as exc:
            raise ValueError(f"Invalid numeric value for {field_name}: {value!r}") from exc
        return parsed
    raise ValueError(f"Unsupported type for {field_name}: {type(value).__name__}")


def _format_equation_latex(terms: list[tuple[str, Fraction]], rhs: Fraction) -> str:
    """Format a linear equation as a clean KaTeX string."""
    if not terms:
        return f"0 = {format_fraction(rhs)}"
    parts: list[str] = []
    for road_id, coeff in terms:
        if coeff == 0:
            continue
        abs_coeff = abs(coeff)
        coeff_str = "" if abs_coeff == 1 else f"{format_fraction(abs_coeff)} "
        var_latex = f"x_{{{road_id}}}"
        if not parts:
            prefix = "-" if coeff < 0 else ""
            parts.append(f"{prefix}{coeff_str}{var_latex}")
        else:
            sign = " - " if coeff < 0 else " + "
            parts.append(f"{sign}{coeff_str}{var_latex}")
    lhs = "".join(parts) if parts else "0"
    return f"{lhs} = {format_fraction(rhs)}"


def build_linear_system(payload: dict[str, Any]) -> LinearSystem:
    """Validate network JSON input and construct exact Ax = b equations."""
    if not isinstance(payload, dict):
        raise ValueError("Payload must be a JSON object.")

    raw_junctions = payload.get("junctions", [])
    raw_roads = payload.get("roads", [])
    if not isinstance(raw_junctions, list) or not isinstance(raw_roads, list):
        raise ValueError("'junctions' and 'roads' must be lists.")

    junctions: list[JunctionSpec] = []
    seen_junctions: set[str] = set()
    for idx, raw_j in enumerate(raw_junctions):
        if not isinstance(raw_j, dict):
            raise ValueError(f"Junction at index {idx} must be an object.")
        raw_id = raw_j.get("id")
        j_id = "" if raw_id is None else str(raw_id).strip()
        if not j_id:
            raise ValueError(f"Junction at index {idx} is missing a non-empty 'id'.")
        if j_id in seen_junctions:
            raise ValueError(f"Duplicate junction id: {j_id!r}")
        seen_junctions.add(j_id)

        inflow_raw = raw_j.get("externalInflow", 0)
        outflow_raw = raw_j.get("externalOutflow", 0)
        inflow = Fraction(0) if inflow_raw is None else parse_fraction(inflow_raw, f"{j_id}.externalInflow")
        outflow = Fraction(0) if outflow_raw is None else parse_fraction(outflow_raw, f"{j_id}.externalOutflow")
        if inflow < 0 or outflow < 0:
            raise ValueError(f"Junction {j_id} external inflow/outflow cannot be negative.")
        junctions.append(JunctionSpec(id=j_id, external_inflow=inflow, external_outflow=outflow))

    roads: list[RoadSpec] = []
    road_index: dict[str, int] = {}
    for idx, raw_r in enumerate(raw_roads):
        if not isinstance(raw_r, dict):
            raise ValueError(f"Road at index {idx} must be an object.")
        raw_r_id = raw_r.get("id")
        r_id = "" if raw_r_id is None else str(raw_r_id).strip()
        if not r_id:
            raise ValueError(f"Road at index {idx} is missing a non-empty 'id'.")
        if r_id in road_index:
            raise ValueError(f"Duplicate road id: {r_id!r}")

        raw_from = raw_r.get("from")
        raw_to = raw_r.get("to")
        from_j = "" if raw_from is None else str(raw_from).strip()
        to_j = "" if raw_to is None else str(raw_to).strip()
        if not from_j or not to_j:
            raise ValueError(f"Road {r_id} is missing 'from' or 'to' junction.")
        if from_j not in seen_junctions or to_j not in seen_junctions:
            raise ValueError(f"Road {r_id} references unknown junction(s): {from_j!r} -> {to_j!r}")

        measured_raw = raw_r.get("measuredFlow", None)
        measured = (
            None
            if measured_raw is None or (isinstance(measured_raw, str) and not measured_raw.strip())
            else parse_fraction(measured_raw, f"{r_id}.measuredFlow")
        )

        capacity_raw = raw_r.get("capacity", None)
        capacity = (
            None
            if capacity_raw is None or (isinstance(capacity_raw, str) and not capacity_raw.strip())
            else parse_fraction(capacity_raw, f"{r_id}.capacity")
        )
        if capacity is not None and capacity < 0:
            raise ValueError(f"Road {r_id} capacity cannot be negative.")

        road_index[r_id] = len(roads)
        roads.append(
            RoadSpec(
                id=r_id,
                from_junction=from_j,
                to_junction=to_j,
                measured_flow=measured,
                capacity=capacity,
            )
        )

    num_vars = len(roads)
    A: list[list[Fraction]] = []
    b: list[Fraction] = []
    row_sources: list[dict[str, Any]] = []
    equations_meta: list[dict[str, Any]] = []

    # 1. Junction conservation: sum(inflow roads) - sum(outflow roads) = external_outflow - external_inflow
    for j in junctions:
        row = [Fraction(0)] * num_vars
        incident_ids: list[str] = []
        for col, road in enumerate(roads):
            touched = False
            if road.to_junction == j.id:
                row[col] += Fraction(1)
                touched = True
            if road.from_junction == j.id:
                row[col] -= Fraction(1)
                touched = True
            if touched:
                incident_ids.append(road.id)

        rhs = j.external_outflow - j.external_inflow
        terms = [(roads[c].id, row[c]) for c in range(num_vars) if row[c] != 0]
        latex = _format_equation_latex(terms, rhs)

        meta = {
            "sourceType": "junction",
            "sourceId": j.id,
            "incidentRoadIds": incident_ids,
            "latex": latex,
        }
        A.append(row)
        b.append(rhs)
        row_sources.append(meta)
        equations_meta.append(meta)

    # 2. Sensor measurement equations: x_e = m_e
    for col, road in enumerate(roads):
        if road.measured_flow is None:
            continue
        row = [Fraction(0)] * num_vars
        row[col] = Fraction(1)
        rhs = road.measured_flow
        latex = _format_equation_latex([(road.id, Fraction(1))], rhs)
        meta = {
            "sourceType": "measurement",
            "sourceId": road.id,
            "incidentRoadIds": [road.id],
            "latex": latex,
        }
        A.append(row)
        b.append(rhs)
        row_sources.append(meta)
        equations_meta.append(meta)

    return LinearSystem(
        junctions=junctions,
        roads=roads,
        road_index=road_index,
        A=A,
        b=b,
        row_sources=row_sources,
        equations_meta=equations_meta,
    )
