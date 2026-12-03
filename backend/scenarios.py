"""Built-in mathematically verified sample scenarios for FlowMatrix."""

SCENARIOS: dict[str, dict] = {
    "balanced-grid": {
        "id": "balanced-grid",
        "name": "Balanced Grid",
        "subtitle": "Unique exact solution",
        "description": "Four-junction directed corridor where two strategic sensors uniquely determine all five road flows.",
        "junctions": [
            {"id": "J1", "externalInflow": 300, "externalOutflow": 0, "x": 120, "y": 220},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 0, "x": 360, "y": 110},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 0, "x": 360, "y": 330},
            {"id": "J4", "externalInflow": 0, "externalOutflow": 300, "x": 600, "y": 220},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "180", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R3", "from": "J2", "to": "J3", "measuredFlow": "60", "capacity": None},
            {"id": "R4", "from": "J2", "to": "J4", "measuredFlow": None, "capacity": None},
            {"id": "R5", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
        ],
    },
    "downtown-loop": {
        "id": "downtown-loop",
        "name": "Downtown Loop",
        "subtitle": "Partial observability",
        "description": "Entry roads are uniquely determined while a circulating loop remains algebraically undetermined and physically bounded by road capacity.",
        "junctions": [
            {"id": "J1", "externalInflow": 240, "externalOutflow": 0, "x": 120, "y": 220},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 0, "x": 360, "y": 110},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 100, "x": 360, "y": 330},
            {"id": "J4", "externalInflow": 0, "externalOutflow": 140, "x": 600, "y": 220},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "150", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R3", "from": "J2", "to": "J3", "measuredFlow": None, "capacity": "220"},
            {"id": "R4", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
            {"id": "R5", "from": "J4", "to": "J2", "measuredFlow": None, "capacity": None},
        ],
    },
    "faulty-counter": {
        "id": "faulty-counter",
        "name": "Faulty Counter",
        "subtitle": "Inconsistent system",
        "description": "Conflicting measurements create an algebraic contradiction (0 = 80) across both local J1 balance and downstream conservation.",
        "junctions": [
            {"id": "J1", "externalInflow": 200, "externalOutflow": 0, "x": 120, "y": 220},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 120, "x": 340, "y": 110},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 0, "x": 340, "y": 330},
            {"id": "J4", "externalInflow": 0, "externalOutflow": 80, "x": 580, "y": 330},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "150", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J3", "measuredFlow": "130", "capacity": None},
            {"id": "R3", "from": "J2", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R4", "from": "J3", "to": "J4", "measuredFlow": None, "capacity": None},
        ],
    },
    "negative-flow-trap": {
        "id": "negative-flow-trap",
        "name": "Negative Flow Trap",
        "subtitle": "Mathematically exact, physically invalid",
        "description": "All five road flows solve uniquely with zero residual, yet R2 calculates to -20 v/h, violating physical one-way direction.",
        "junctions": [
            {"id": "J1", "externalInflow": 100, "externalOutflow": 0, "x": 120, "y": 120},
            {"id": "J2", "externalInflow": 0, "externalOutflow": 140, "x": 400, "y": 120},
            {"id": "J3", "externalInflow": 0, "externalOutflow": 60, "x": 400, "y": 320},
            {"id": "J4", "externalInflow": 100, "externalOutflow": 0, "x": 120, "y": 320},
        ],
        "roads": [
            {"id": "R1", "from": "J1", "to": "J2", "measuredFlow": "120", "capacity": None},
            {"id": "R2", "from": "J1", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R3", "from": "J4", "to": "J2", "measuredFlow": "70", "capacity": None},
            {"id": "R4", "from": "J4", "to": "J3", "measuredFlow": None, "capacity": None},
            {"id": "R5", "from": "J2", "to": "J3", "measuredFlow": None, "capacity": None},
        ],
    },
}


def list_scenarios() -> list[dict]:
    """Return all built-in scenarios in display order."""
    return [
        SCENARIOS["balanced-grid"],
        SCENARIOS["downtown-loop"],
        SCENARIOS["faulty-counter"],
        SCENARIOS["negative-flow-trap"],
    ]
