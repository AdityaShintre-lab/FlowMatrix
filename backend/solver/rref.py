"""Exact rational Gauss-Jordan RREF with row-transformation contradiction certificates."""

from dataclasses import dataclass
from fractions import Fraction
from typing import Any

from .equations import format_fraction


@dataclass
class ContradictionCertificate:
    row_index: int
    rhs_value: Fraction
    latex: str
    multipliers: list[Fraction]
    participating_junction_ids: list[str]
    participating_road_ids: list[str]


@dataclass
class RREFResult:
    rref_matrix: list[list[Fraction]]  # m x (num_vars + 1)
    pivot_cols: list[int]
    free_cols: list[int]
    pivot_row_for_col: dict[int, int]
    rank: int
    is_consistent: bool
    contradiction: ContradictionCertificate | None
    contradictions: list[ContradictionCertificate]
    initial_rows_str: list[list[str]]
    rref_rows_str: list[list[str]]


def compute_exact_rref(
    A: list[list[Fraction]],
    b: list[Fraction],
    num_vars: int,
    row_sources: list[dict[str, Any]],
) -> RREFResult:
    """Compute exact Fraction RREF of [A | b] while tracking row multipliers [A | b | I]."""
    num_rows = len(A)
    initial_rows_str = [
        [format_fraction(val) for val in (A[r] + [b[r]])]
        for r in range(num_rows)
    ]

    if num_rows == 0:
        return RREFResult(
            rref_matrix=[],
            pivot_cols=[],
            free_cols=list(range(num_vars)),
            pivot_row_for_col={},
            rank=0,
            is_consistent=True,
            contradiction=None,
            contradictions=[],
            initial_rows_str=[],
            rref_rows_str=[],
        )

    # Augmented tableau [A | b | I_m] so every row tracks u^T such that row = u^T [A | b]
    tableau: list[list[Fraction]] = []
    for r in range(num_rows):
        ident = [Fraction(1) if c == r else Fraction(0) for c in range(num_rows)]
        tableau.append(list(A[r]) + [b[r]] + ident)

    pivot_cols: list[int] = []
    pivot_row_for_col: dict[int, int] = {}
    pivot_row = 0

    for col in range(num_vars):
        if pivot_row >= num_rows:
            break

        chosen = None
        for r in range(pivot_row, num_rows):
            if tableau[r][col] != 0:
                chosen = r
                break
        if chosen is None:
            continue

        if chosen != pivot_row:
            tableau[pivot_row], tableau[chosen] = tableau[chosen], tableau[pivot_row]

        pivot_val = tableau[pivot_row][col]
        if pivot_val != 1:
            tableau[pivot_row] = [val / pivot_val for val in tableau[pivot_row]]

        for r in range(num_rows):
            if r == pivot_row:
                continue
            factor = tableau[r][col]
            if factor != 0:
                tableau[r] = [
                    tableau[r][k] - factor * tableau[pivot_row][k]
                    for k in range(len(tableau[r]))
                ]

        pivot_cols.append(col)
        pivot_row_for_col[col] = pivot_row
        pivot_row += 1

    free_cols = [c for c in range(num_vars) if c not in pivot_row_for_col]
    rref_matrix = [row[: num_vars + 1] for row in tableau]
    rref_rows_str = [
        [format_fraction(val) for val in row]
        for row in rref_matrix
    ]

    contradictions: list[ContradictionCertificate] = []
    for r in range(num_rows):
        lhs_is_zero = all(tableau[r][c] == 0 for c in range(num_vars))
        rhs_val = tableau[r][num_vars]
        if lhs_is_zero and rhs_val != 0:
            multipliers = tableau[r][num_vars + 1 :]
            junction_ids: list[str] = []
            road_ids: list[str] = []
            for src_idx, coeff in enumerate(multipliers):
                if coeff == 0:
                    continue
                src = row_sources[src_idx]
                if src["sourceType"] == "junction":
                    if src["sourceId"] not in junction_ids:
                        junction_ids.append(src["sourceId"])
                elif src["sourceType"] == "measurement":
                    if src["sourceId"] not in road_ids:
                        road_ids.append(src["sourceId"])
            contradictions.append(
                ContradictionCertificate(
                    row_index=r,
                    rhs_value=rhs_val,
                    latex=f"0 = {format_fraction(rhs_val)}",
                    multipliers=multipliers,
                    participating_junction_ids=junction_ids,
                    participating_road_ids=road_ids,
                )
            )

    contradiction = contradictions[0] if contradictions else None

    return RREFResult(
        rref_matrix=rref_matrix,
        pivot_cols=pivot_cols,
        free_cols=free_cols,
        pivot_row_for_col=pivot_row_for_col,
        rank=len(pivot_cols),
        is_consistent=(contradiction is None),
        contradiction=contradiction,
        contradictions=contradictions,
        initial_rows_str=initial_rows_str,
        rref_rows_str=rref_rows_str,
    )
