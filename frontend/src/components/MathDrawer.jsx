import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import MathFormula from './MathFormula.jsx';

export default function MathDrawer({
  expanded,
  onToggleExpand,
  activeTab,
  onChangeTab,
  analysis,
  onHoverEquation,
  onPinEquation,
  pinnedEquationKey,
}) {
  const summary = analysis?.summary;
  const math = analysis?.math;
  const equations = math?.equations || [];
  const matrix = math?.augmentedMatrix;
  const contradiction = math?.contradiction;
  const verification = math?.verification;

  const conflictJunctions = new Set(contradiction?.participatingJunctionIds || []);
  const conflictRoads = new Set(contradiction?.participatingRoadIds || []);

  const pivotSet = new Set(matrix?.pivotCols || []);
  const freeSet = new Set(matrix?.freeCols || []);

  return (
    <section
      className={`math-drawer ${expanded ? 'expanded' : ''}`}
      aria-label="Mathematical Analysis Drawer"
    >
      <div className="drawer-header">
        <div className="drawer-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'equations'}
            className={`drawer-tab ${activeTab === 'equations' ? 'active' : ''}`}
            onClick={() => {
              onChangeTab('equations');
              if (!expanded) onToggleExpand();
            }}
          >
            Conservation Equations
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'matrix'}
            className={`drawer-tab ${activeTab === 'matrix' ? 'active' : ''}`}
            onClick={() => {
              onChangeTab('matrix');
              if (!expanded) onToggleExpand();
            }}
          >
            Augmented Matrix & RREF
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'verification'}
            className={`drawer-tab ${activeTab === 'verification' ? 'active' : ''}`}
            onClick={() => {
              onChangeTab('verification');
              if (!expanded) onToggleExpand();
            }}
          >
            Verification & Method
          </button>
        </div>

        <div className="top-bar-group">
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
            {summary
              ? `Rank(A) = ${summary.rank} · Free Vars = ${summary.freeVariableCount}`
              : 'No matrix'}
          </span>
          {pinnedEquationKey && (
            <button
              type="button"
              className="canvas-ctrl-btn"
              onClick={() => onPinEquation?.(null)}
              title="Clear the pinned equation highlight"
            >
              Clear highlight
            </button>
          )}
          <button
            type="button"
            className="canvas-ctrl-btn"
            onClick={onToggleExpand}
            aria-label={expanded ? 'Collapse math drawer' : 'Expand math drawer'}
          >
            {expanded ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="drawer-body">
          {activeTab === 'equations' && (
            <div>
              {contradiction && (
                <div
                  className="equation-row conflict"
                  style={{ marginBottom: 10, justifyContent: 'flex-start' }}
                >
                  <strong style={{ color: 'var(--conflict-red)', fontSize: 12.5 }}>
                    Equations participating in contradiction certificate (<MathFormula tex={contradiction.latex} />):
                  </strong>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    {contradiction.note}
                  </span>
                </div>
              )}

              {equations.length > 0 && (
                <p className="equation-help">
                  Select an equation to highlight the junction and roads it describes. Select it again or use “Clear highlight” to remove the highlight.
                </p>
              )}
              {equations.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  Add junctions and roads to generate conservation equations.
                </div>
              ) : (
                equations.map((eq, idx) => {
                  const isConflict =
                    (eq.sourceType === 'junction' && conflictJunctions.has(eq.sourceId)) ||
                    (eq.sourceType === 'measurement' && conflictRoads.has(eq.sourceId));
                  return (
                    <div
                      key={`${eq.sourceType}-${eq.sourceId}-${idx}`}
                      className={`equation-row ${isConflict ? 'conflict' : ''} ${pinnedEquationKey === `${eq.sourceType}-${eq.sourceId}` ? 'pinned' : ''}`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={pinnedEquationKey === `${eq.sourceType}-${eq.sourceId}`}
                      title="Select to highlight this equation's junction and roads"
                      onClick={() => onPinEquation?.(eq)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onPinEquation?.(eq);
                        }
                      }}
                      onMouseEnter={() =>
                        onHoverEquation(
                          eq.sourceType === 'junction' ? eq.sourceId : null,
                          eq.incidentRoadIds || []
                        )
                      }
                      onMouseLeave={() => {
                        if (!pinnedEquationKey) onHoverEquation(null, []);
                      }}
                    >
                      <span className="mono" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {eq.sourceType === 'junction' ? `Junction ${eq.sourceId}` : `Sensor ${eq.sourceId}`}
                      </span>
                      <MathFormula tex={eq.latex} />
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'matrix' && matrix && (
            <div>
              {contradiction && (
                <div
                  className="equation-row conflict"
                  style={{ marginBottom: 10, justifyContent: 'flex-start' }}
                >
                  <strong style={{ color: 'var(--conflict-red)', fontSize: 12.5 }}>
                    Equations participating in contradiction certificate:
                  </strong>
                  <span className="mono" style={{ fontSize: 12 }}>
                    Row {contradiction.rowIndex + 1} (<MathFormula tex={contradiction.latex} />)
                  </span>
                </div>
              )}

              <div className="matrix-grid-wrap">
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 6 }}>
                    Augmented Matrix [A | b]
                  </div>
                  <table className="matrix-table">
                    <thead>
                      <tr>
                        {matrix.columns.map((col, idx) => (
                          <th key={col + idx}>{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.initialRows.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {row.map((val, cIdx) => (
                            <td key={cIdx}>{val}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 6 }}>
                    Exact Fraction RREF (Pivot = Green, Free = Amber)
                  </div>
                  <table className="matrix-table">
                    <thead>
                      <tr>
                        {matrix.columns.map((col, idx) => {
                          const cls = pivotSet.has(idx)
                            ? 'pivot-col'
                            : freeSet.has(idx)
                            ? 'free-col'
                            : '';
                          return (
                            <th key={col + idx} className={cls}>
                              {col}
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.rrefRows.map((row, rIdx) => {
                        const isContra = contradiction && contradiction.rowIndex === rIdx;
                        return (
                          <tr key={rIdx} className={isContra ? 'contradiction-row' : ''}>
                            {row.map((val, cIdx) => (
                              <td key={cIdx}>{val}</td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'verification' && verification && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="card" style={{ padding: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 4 }}>
                  {verification.method} —{' '}
                  <span style={{ color: verification.verified ? 'var(--emerald)' : 'var(--conflict-red)' }}>
                    {verification.verified ? 'Verified (Ax - b = 0)' : 'Inconsistent'}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{verification.note}</div>
                {verification.maxResidual !== null && (
                  <div className="mono" style={{ fontSize: 12, marginTop: 4 }}>
                    Max Residual: {verification.maxResidual}
                  </div>
                )}
              </div>

              <div className="card" style={{ padding: 10, fontSize: 12, lineHeight: 1.5 }}>
                <strong>Precision Model Separation:</strong>
                <div>
                  1. <strong>Exact Rational RREF (Python Fraction):</strong> Computes rank, pivot/free columns, exact individual road values, parametric expressions, and contradiction certificates.
                </div>
                <div>
                  2. <strong>Numerical LP Bounds (SciPy HiGHS):</strong> Evaluates complete-network feasibility and min/max ranges for undetermined roads under physical constraints (0 ≤ x ≤ capacity). LP intervals are never treated as exact RREF values.
                </div>
              </div>

              {verification.equationResiduals?.length > 0 && (
                <table className="matrix-table" style={{ width: 'auto' }}>
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Residual (Ax - b)</th>
                      <th>Satisfied</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verification.equationResiduals.map((item, idx) => (
                      <tr key={idx}>
                        <td style={{ textAlign: 'left' }}>
                          {item.sourceType} {item.sourceId}
                        </td>
                        <td>{item.residual}</td>
                        <td>{item.satisfied ? 'Yes' : 'No'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
