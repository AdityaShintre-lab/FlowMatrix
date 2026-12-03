import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  GitCommitHorizontal,
  Infinity as InfinityIcon,
  X,
} from 'lucide-react';

function formatBoundsLabel(bounds) {
  if (!bounds) return 'Undetermined';
  const fmt = (n) => {
    if (n === null || n === undefined) return '?';
    return Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString();
  };
  if (bounds.unboundedHigh || bounds.max === null) {
    return `${fmt(bounds.min)}–∞`;
  }
  return `${fmt(bounds.min)}–${fmt(bounds.max)}`;
}

function getPillVisuals(roadAnalysis, isConflictParticipant) {
  if (!roadAnalysis) {
    return {
      className: 'state-unbounded',
      icon: <GitCommitHorizontal size={12} color="var(--unbounded-slate)" />,
      valueText: '—',
      faultIcon: null,
    };
  }

  const hasFault =
    roadAnalysis.physicalValidity !== 'valid' ||
    roadAnalysis.algebraicStatus === 'inconsistent' ||
    isConflictParticipant;

  let stateClass = 'state-unbounded';
  if (hasFault) stateClass = 'state-fault';
  else if (roadAnalysis.provenance === 'measured') stateClass = 'state-measured';
  else if (roadAnalysis.displayStatus === 'exact') stateClass = 'state-exact';
  else if (roadAnalysis.displayStatus === 'bounded') stateClass = 'state-bounded';

  const icon =
    roadAnalysis.provenance === 'measured' ? (
      <Activity size={12} color="var(--measured-teal)" aria-hidden="true" />
    ) : roadAnalysis.displayStatus === 'exact' ? (
      <Check size={12} color="var(--derived-emerald)" aria-hidden="true" />
    ) : roadAnalysis.displayStatus === 'bounded' ? (
      <GitCommitHorizontal size={12} color="var(--bounded-amber)" aria-hidden="true" />
    ) : (
      <InfinityIcon size={12} color="var(--unbounded-slate)" aria-hidden="true" />
    );

  let valueText = '∞';
  if (roadAnalysis.algebraicStatus === 'inconsistent') {
    valueText = roadAnalysis.measuredFlow !== null ? `${roadAnalysis.measuredFlow} v/h` : 'Conflict';
  } else if (roadAnalysis.exactValue !== null) {
    valueText = `${roadAnalysis.exactValue} v/h`;
  } else if (roadAnalysis.displayStatus === 'bounded' && roadAnalysis.bounds) {
    valueText = `${formatBoundsLabel(roadAnalysis.bounds)} v/h`;
  } else if (roadAnalysis.physicalValidity === 'infeasible') {
    valueText = 'Infeasible';
  } else if (roadAnalysis.bounds) {
    valueText = formatBoundsLabel(roadAnalysis.bounds);
  }

  const faultIcon = hasFault ? (
    <span className="road-pill-fault-tag" title={roadAnalysis.physicalValidity}>
      <AlertTriangle size={12} aria-hidden="true" />
    </span>
  ) : null;

  return { className: stateClass, icon, valueText, faultIcon };
}

export default function RoadPillOverlay({
  roads,
  pillPositions,
  canvasSize = { width: 0, height: 0 },
  analysis,
  selection,
  highlightedRoadIds,
  onSelectRoad,
  onMeasurePillSizes,
  sensorEditRoadId,
  onCloseSensorEdit,
  onCommitSensorMeasurement,
  presentationMode,
}) {
  const [draftFlow, setDraftFlow] = useState('');
  const pillNodeRefs = useRef({});
  const lastSizesSigRef = useRef('');
  const conflictRoads = new Set(
    analysis?.math?.contradiction?.participatingRoadIds || []
  );

  useLayoutEffect(() => {
    if (!onMeasurePillSizes) return;
    const measured = {};
    const sigParts = [];
    roads.forEach((road) => {
      const el = pillNodeRefs.current[road.id];
      if (el) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        measured[road.id] = { width: w, height: h };
        sigParts.push(`${road.id}:${w}x${h}`);
      }
    });
    const sig = sigParts.join('|');
    if (sig && sig !== lastSizesSigRef.current) {
      lastSizesSigRef.current = sig;
      onMeasurePillSizes(measured);
    }
  });

  useEffect(() => {
    if (!sensorEditRoadId) return;
    const target = roads.find((r) => r.id === sensorEditRoadId);
    setDraftFlow(target?.measuredFlow ?? '');
  }, [sensorEditRoadId, roads]);

  const activeSensorRoad = sensorEditRoadId
    ? roads.find((r) => r.id === sensorEditRoadId)
    : null;
  const activeSensorPos = sensorEditRoadId ? pillPositions[sensorEditRoadId] : null;

  const popoverLeft =
    activeSensorPos && canvasSize.width > 0
      ? Math.min(Math.max(12, activeSensorPos.x - 110), Math.max(12, canvasSize.width - 232))
      : activeSensorPos
      ? Math.max(12, activeSensorPos.x - 110)
      : 12;
  const popoverTop =
    activeSensorPos && canvasSize.height > 0
      ? Math.min(Math.max(12, activeSensorPos.y + 20), Math.max(12, canvasSize.height - 96))
      : activeSensorPos
      ? Math.max(12, activeSensorPos.y + 20)
      : 12;

  return (
    <div className="pill-overlay-layer">
      <svg
        width="100%"
        height="100%"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        aria-hidden="true"
      >
        {roads.map((road) => {
          const pos = pillPositions[road.id];
          if (!pos || !pos.leader) return null;
          return (
            <line
              key={`leader-${road.id}`}
              x1={pos.anchorX}
              y1={pos.anchorY}
              x2={pos.x}
              y2={pos.y}
              stroke="#94A3B8"
              strokeWidth="1.25"
              strokeDasharray="2 2"
            />
          );
        })}
      </svg>

      {roads.map((road) => {
        const pos = pillPositions[road.id];
        if (!pos) return null;
        const roadAnalysis = analysis?.roads?.[road.id];
        const isSelected = selection?.type === 'road' && selection.id === road.id;
        const isHighlighted = highlightedRoadIds?.has(road.id);
        const visuals = getPillVisuals(roadAnalysis, conflictRoads.has(road.id));

        return (
          <button
            key={road.id}
            ref={(el) => {
              if (el) pillNodeRefs.current[road.id] = el;
              else delete pillNodeRefs.current[road.id];
            }}
            type="button"
            className={`road-pill ${visuals.className} ${isSelected ? 'selected' : ''} ${
              isHighlighted ? 'highlighted' : ''
            }`}
            style={{
              left: 0,
              top: 0,
              transform: `translate(-50%, -50%) translate3d(${pos.x}px, ${pos.y}px, 0)`,
              fontSize: presentationMode ? '12.5px' : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation();
              onSelectRoad(road.id);
            }}
            aria-label={`Road ${road.id} (${road.from} to ${road.to}): ${visuals.valueText}`}
          >
            {visuals.icon}
            <span className="road-pill-id">{road.id}</span>
            <span className="road-pill-value">{visuals.valueText}</span>
            {visuals.faultIcon}
          </button>
        );
      })}

      {activeSensorRoad && activeSensorPos && !presentationMode && (
        <form
          className="sensor-popover"
          style={{
            left: popoverLeft,
            top: popoverTop,
          }}
          onSubmit={(e) => {
            e.preventDefault();
            onCommitSensorMeasurement(activeSensorRoad.id, draftFlow.trim() || null);
            onCloseSensorEdit();
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sensor-popover-title">
            <span className="mono">
              Sensor · {activeSensorRoad.id} ({activeSensorRoad.from}→{activeSensorRoad.to})
            </span>
            <button
              type="button"
              className="canvas-ctrl-btn"
              onClick={onCloseSensorEdit}
              aria-label="Close sensor input"
            >
              <X size={13} />
            </button>
          </div>
          <div className="input-row">
            <input
              type="text"
              className="text-input mono"
              placeholder="Flow (v/h) or empty"
              value={draftFlow}
              onChange={(e) => setDraftFlow(e.target.value)}
              autoFocus
            />
            <button type="submit" className="btn btn-primary">
              Set
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
