import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  GitCommitHorizontal,
  Infinity as InfinityIcon,
  Trash2,
  X,
} from 'lucide-react';

function formatBounds(bounds) {
  if (!bounds) return '—';
  const fmt = (n) => {
    if (n === null || n === undefined) return '∞';
    return Number.isInteger(n) ? String(n) : Number(n.toFixed(4)).toString();
  };
  const lo = bounds.unboundedLow ? '-∞' : fmt(bounds.min);
  const hi = bounds.unboundedHigh ? '∞' : fmt(bounds.max);
  return `${lo} – ${hi} v/h`;
}

function ProvenanceBadge({ provenance }) {
  return provenance === 'measured' ? (
    <span className="badge badge-measured">
      <Activity size={11} /> Measured
    </span>
  ) : (
    <span className="badge badge-derived">Derived</span>
  );
}

function AlgebraicBadge({ algebraicStatus }) {
  if (algebraicStatus === 'exact') {
    return (
      <span className="badge badge-exact">
        <Check size={11} /> Exact (RREF)
      </span>
    );
  }
  if (algebraicStatus === 'inconsistent') {
    return (
      <span className="badge badge-fault">
        <AlertTriangle size={11} /> Inconsistent
      </span>
    );
  }
  return <span className="badge badge-bounded">Undetermined</span>;
}

function DisplayBoundsBadge({ displayStatus }) {
  if (displayStatus === 'exact') {
    return <span className="badge badge-exact">Exact</span>;
  }
  if (displayStatus === 'bounded') {
    return (
      <span className="badge badge-bounded">
        <GitCommitHorizontal size={11} /> Bounded (LP)
      </span>
    );
  }
  if (displayStatus === 'inconsistent') {
    return <span className="badge badge-fault">Inconsistent</span>;
  }
  return (
    <span className="badge badge-unbounded">
      <InfinityIcon size={11} /> Unbounded
    </span>
  );
}

function PhysicalBadge({ physicalValidity }) {
  if (physicalValidity === 'valid') {
    return (
      <span className="badge badge-exact">
        <Check size={11} /> Valid
      </span>
    );
  }
  const labels = {
    negative_flow: 'Negative flow',
    over_capacity: 'Over capacity',
    infeasible: 'Infeasible',
  };
  return (
    <span className="badge badge-fault">
      <AlertTriangle size={11} /> {labels[physicalValidity] || physicalValidity}
    </span>
  );
}

export default function RightInspector({
  collapsed = false,
  graph,
  analysis,
  selection,
  presentationMode,
  onClearSelection,
  onSelectRoad,
  onUpdateRoadMeasurement,
  onUpdateRoadCapacity,
  onDeleteRoad,
  onUpdateJunctionFlows,
  onDeleteJunction,
  onOpenContradictionDrawer,
}) {
  const summary = analysis?.summary;
  const contradiction = analysis?.math?.contradiction;
  const systemInconsistent = summary?.systemStatus === 'inconsistent';

  const selectedRoad =
    selection?.type === 'road'
      ? graph.roads.find((r) => r.id === selection.id)
      : null;
  const selectedRoadAnalysis = selectedRoad
    ? analysis?.roads?.[selectedRoad.id]
    : null;

  const selectedJunction =
    selection?.type === 'junction'
      ? graph.junctions.find((j) => j.id === selection.id)
      : null;
  const selectedJunctionAnalysis = selectedJunction
    ? analysis?.junctions?.[selectedJunction.id]
    : null;

  const title = selectedRoad
    ? `Road ${selectedRoad.id}`
    : selectedJunction
    ? `Junction ${selectedJunction.id}`
    : 'Network Overview';

  const subtitle = selectedRoad
    ? `${selectedRoad.from} → ${selectedRoad.to}`
    : selectedJunction
    ? 'Conservation Node'
    : 'Live Mathematical Summary';

  return (
    <aside
      className={`right-inspector ${collapsed ? 'collapsed' : ''}`}
      aria-label="Contextual Inspector"
    >
      <div className="inspector-header">
        <div>
          <div className="inspector-title">{title}</div>
          <div className="inspector-subtitle mono">{subtitle}</div>
        </div>
        {(selectedRoad || selectedJunction) && (
          <button
            type="button"
            className="canvas-ctrl-btn"
            onClick={onClearSelection}
            title="Back to Network Overview"
            aria-label="Back to Network Overview"
          >
            <X size={15} />
          </button>
        )}
      </div>

      <div className="inspector-body">
        {/* Mode A — Network Overview */}
        {!selectedRoad && !selectedJunction && (
          <>
            <div className="card">
              <h3 className="card-title">Network Metrics</h3>
              <div className="kpi-grid">
                <div className="kpi-box">
                  <div className="kpi-label">Junctions</div>
                  <div className="kpi-val">{summary?.junctionCount ?? graph.junctions.length}</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Roads</div>
                  <div className="kpi-val">{summary?.roadCount ?? graph.roads.length}</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Measured</div>
                  <div className="kpi-val">{summary?.measuredCount ?? 0}</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Derived Exact</div>
                  <div className="kpi-val">{summary?.derivedExactCount ?? 0}</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Bounded (LP)</div>
                  <div className="kpi-val">{summary?.boundedCount ?? 0}</div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-label">Unbounded</div>
                  <div className="kpi-val">{summary?.unboundedCount ?? 0}</div>
                </div>
              </div>
            </div>

            <div className="card">
              <h3 className="card-title">Observability & Status</h3>
              <div className="dimension-row">
                <span>Exact Observability</span>
                <strong className="mono">{summary?.observabilityPct ?? 0}%</strong>
              </div>
              <div className="dimension-row">
                <span>System Class</span>
                <strong className="mono">{summary?.systemStatus ?? '—'}</strong>
              </div>
              <div className="dimension-row">
                <span>Matrix Rank / Free Vars</span>
                <strong className="mono">
                  {summary ? `${summary.rank} / ${summary.freeVariableCount}` : '—'}
                </strong>
              </div>
              <div className="dimension-row">
                <span>Physical Status</span>
                <PhysicalBadge physicalValidity={summary?.physicalStatus || 'valid'} />
              </div>
            </div>

            {contradiction && (
              <div
                className="card"
                style={{ borderColor: '#FECACA', background: 'var(--conflict-soft)' }}
              >
                <h3 className="card-title" style={{ color: 'var(--conflict-red)' }}>
                  Contradiction Detected
                </h3>
                <p style={{ fontSize: 12.5, margin: '0 0 8px', lineHeight: 1.45 }}>
                  Exact RREF yields <strong className="mono">{contradiction.latex}</strong>.
                  Equations participating in contradiction certificate:
                </p>
                <div className="mono" style={{ fontSize: 12, marginBottom: 10 }}>
                  Junctions:{' '}
                  {contradiction.participatingJunctionIds.length > 0
                    ? contradiction.participatingJunctionIds.join(', ')
                    : 'None'}
                  <br />
                  Measurements:{' '}
                  {contradiction.participatingRoadIds.length > 0
                    ? contradiction.participatingRoadIds.join(', ')
                    : 'None'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 10 }}>
                  {contradiction.note}
                </div>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={onOpenContradictionDrawer}
                >
                  Inspect RREF Contradiction
                </button>
              </div>
            )}
          </>
        )}

        {/* Mode B — Road Inspector */}
        {selectedRoad && (
          <>
            <div className="card road-explanation">
              <h3 className="card-title">Why this road has this result</h3>
              <p>
                {systemInconsistent
                  ? 'The network equations conflict, so no road has a valid solved flow yet. Check the red equations below and review the sensor measurements before trusting any road value.'
                  : selectedRoadAnalysis?.provenance === 'measured'
                  ? `A sensor directly measured ${selectedRoadAnalysis.measuredFlow ?? selectedRoad.measuredFlow ?? 'this road'} vehicles per hour.`
                  : selectedRoadAnalysis?.algebraicStatus === 'exact'
                  ? `The conservation equations determine this road uniquely as ${selectedRoadAnalysis.exactValue} vehicles per hour. Its value is independent of all free variables.`
                  : selectedRoadAnalysis?.algebraicStatus === 'inconsistent'
                  ? 'The current equation system is inconsistent, so this road cannot be assigned a valid algebraic solution until the conflicting observations are resolved.'
                  : selectedRoadAnalysis?.parametricExpr
                  ? `This road depends on at least one free variable: ${selectedRoadAnalysis.parametricExpr}. The current measurements do not determine one exact value.`
                  : 'The available equations do not determine a unique value for this road.'}
              </p>
              {selectedRoadAnalysis?.displayStatus === 'bounded' && selectedRoadAnalysis?.bounds && (
                <p className="road-explanation-note">
                  Physical constraints narrow its feasible range to {selectedRoadAnalysis.bounds.min ?? '−∞'}–{selectedRoadAnalysis.bounds.max ?? '∞'} vehicles per hour. This is an LP bound, not an exact RREF value.
                </p>
              )}
              {selectedRoadAnalysis?.physicalValidity && selectedRoadAnalysis.physicalValidity !== 'valid' && (
                <p className="road-explanation-warning">
                  Physical check: {selectedRoadAnalysis.physicalValidity.replaceAll('_', ' ')}.
                </p>
              )}
            </div>
            <div className="card">
              <h3 className="card-title">Independent Dimensions</h3>
              <div className="dimension-row">
                <span>Provenance</span>
                <ProvenanceBadge
                  provenance={
                    selectedRoadAnalysis?.provenance ||
                    (selectedRoad.measuredFlow !== null ? 'measured' : 'derived')
                  }
                />
              </div>
              <div className="dimension-row">
                <span>Algebraic Status</span>
                <AlgebraicBadge algebraicStatus={selectedRoadAnalysis?.algebraicStatus} />
              </div>
              <div className="dimension-row">
                <span>Physical Bounds</span>
                <DisplayBoundsBadge displayStatus={selectedRoadAnalysis?.displayStatus} />
              </div>
              <div className="dimension-row">
                <span>Physical Validity</span>
                <PhysicalBadge physicalValidity={selectedRoadAnalysis?.physicalValidity || 'valid'} />
              </div>
            </div>

            <div className="card">
              <h3 className="card-title">Road result</h3>
              {systemInconsistent && (
                <p className="road-explanation-warning" style={{ margin: '0 0 8px' }}>
                  No individual road value is reliable while the full network is inconsistent.
                </p>
              )}
              <div className="dimension-row">
                <span>Exact mathematical flow</span>
                <strong className="mono">
                  {systemInconsistent
                    ? 'No valid value — system inconsistent'
                    : selectedRoadAnalysis?.exactValue !== null &&
                      selectedRoadAnalysis?.exactValue !== undefined
                    ? `${selectedRoadAnalysis.exactValue} v/h`
                    : 'Not uniquely determined'}
                </strong>
              </div>
              <div className="dimension-row">
                <span>Formula (if not exact)</span>
                <span className="mono" style={{ fontSize: 12 }}>
                  {systemInconsistent
                    ? 'Unavailable until the conflict is fixed'
                    : selectedRoadAnalysis?.parametricExpr || '—'}
                </span>
              </div>
              <div className="dimension-row">
                <span>Possible physical range</span>
                <strong className="mono">
                  {systemInconsistent
                    ? 'Not calculated — no valid solution'
                    : selectedRoadAnalysis?.bounds
                    ? formatBounds(selectedRoadAnalysis.bounds)
                    : '—'}
                </strong>
              </div>
              {selectedRoadAnalysis?.bounds && (
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 6 }}>
                  Numerically evaluated using{' '}
                  <strong>{selectedRoadAnalysis.bounds.method}</strong> (not an exact RREF result).
                </div>
              )}
            </div>

            {!presentationMode && (
              <div className="card">
                <h3 className="card-title">Road Inputs</h3>
                <div className="field-group">
                  <label className="field-label" htmlFor="road-measured-input">
                    Measured Flow (v/h or fraction)
                  </label>
                  <div className="input-row">
                    <input
                      id="road-measured-input"
                      type="text"
                      className="text-input mono"
                      placeholder="Unmeasured"
                      value={selectedRoad.measuredFlow ?? ''}
                      onChange={(e) =>
                        onUpdateRoadMeasurement(
                          selectedRoad.id,
                          e.target.value.trim() === '' ? null : e.target.value
                        )
                      }
                    />
                    {selectedRoad.measuredFlow !== null && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => onUpdateRoadMeasurement(selectedRoad.id, null)}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="field-group" style={{ marginBottom: 12 }}>
                  <label className="field-label" htmlFor="road-capacity-input">
                    Capacity Limit (optional v/h)
                  </label>
                  <div className="input-row">
                    <input
                      id="road-capacity-input"
                      type="text"
                      className="text-input mono"
                      placeholder="Uncapacitated"
                      value={selectedRoad.capacity ?? ''}
                      onChange={(e) =>
                        onUpdateRoadCapacity(
                          selectedRoad.id,
                          e.target.value.trim() === '' ? null : e.target.value
                        )
                      }
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => onDeleteRoad(selectedRoad.id)}
                >
                  <Trash2 size={13} /> Delete Road {selectedRoad.id}
                </button>
              </div>
            )}
          </>
        )}

        {/* Mode C — Junction Inspector */}
        {selectedJunction && (
          <>
            <div className="card">
              <h3 className="card-title">Junction Balance</h3>
              <div className="dimension-row">
                <span>Status</span>
                <span
                  className={`badge ${
                    selectedJunctionAnalysis?.balanceStatus === 'conflict'
                      ? 'badge-fault'
                      : 'badge-exact'
                  }`}
                >
                  {selectedJunctionAnalysis?.balanceStatus || 'balanced'}
                </span>
              </div>
              <div className="dimension-row">
                <span>Conservation Residual</span>
                <span className="mono">{selectedJunctionAnalysis?.residual ?? '—'}</span>
              </div>
            </div>

            {!presentationMode && (
              <div className="card">
                <h3 className="card-title">Boundary Flows (v/h)</h3>
                <div className="field-group">
                  <label className="field-label" htmlFor="junction-inflow">
                    External Inflow
                  </label>
                  <input
                    id="junction-inflow"
                    type="text"
                    className="text-input mono"
                    value={selectedJunction.externalInflow ?? 0}
                    onChange={(e) =>
                      onUpdateJunctionFlows(selectedJunction.id, {
                        externalInflow: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="junction-outflow">
                    External Outflow
                  </label>
                  <input
                    id="junction-outflow"
                    type="text"
                    className="text-input mono"
                    value={selectedJunction.externalOutflow ?? 0}
                    onChange={(e) =>
                      onUpdateJunctionFlows(selectedJunction.id, {
                        externalOutflow: e.target.value,
                      })
                    }
                  />
                </div>

                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => onDeleteJunction(selectedJunction.id)}
                >
                  <Trash2 size={13} /> Delete Junction {selectedJunction.id}
                </button>
              </div>
            )}

            <div className="card">
              <h3 className="card-title">Incident Roads</h3>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 6 }}>
                Incoming
              </div>
              <div className="road-chip-list" style={{ marginBottom: 10 }}>
                {graph.roads
                  .filter((r) => r.to === selectedJunction.id)
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="road-chip-btn mono"
                      onClick={() => onSelectRoad(r.id)}
                    >
                      {r.from} <ArrowRight size={11} /> {r.id}
                    </button>
                  ))}
                {graph.roads.filter((r) => r.to === selectedJunction.id).length === 0 && (
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>None</span>
                )}
              </div>

              <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginBottom: 6 }}>
                Outgoing
              </div>
              <div className="road-chip-list">
                {graph.roads
                  .filter((r) => r.from === selectedJunction.id)
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      className="road-chip-btn mono"
                      onClick={() => onSelectRoad(r.id)}
                    >
                      {r.id} <ArrowRight size={11} /> {r.to}
                    </button>
                  ))}
                {graph.roads.filter((r) => r.from === selectedJunction.id).length === 0 && (
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>None</span>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
