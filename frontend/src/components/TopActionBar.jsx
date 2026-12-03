import React from 'react';
import {
  Activity,
  CirclePlus,
  LayoutGrid,
  MousePointer2,
  PanelRight,
  Play,
  Presentation,
  Route,
  X,
} from 'lucide-react';

function getStatusTone(summary, isSolving) {
  if (isSolving || !summary) return '';
  if (summary.systemStatus === 'inconsistent' || summary.physicalStatus !== 'valid') {
    return 'fault';
  }
  if (summary.systemStatus === 'unique') return 'exact';
  return 'partial';
}

export default function TopActionBar({
  toolMode,
  onChangeTool,
  onAutoLayout,
  onSolve,
  isSolving,
  analysis,
  presentationMode,
  onTogglePresentation,
  scenarios,
  activeScenarioId,
  onSelectScenario,
  activeView,
  inspectorOpen,
  onToggleInspector,
}) {
  const summary = analysis?.summary;
  const statusTone = getStatusTone(summary, isSolving);
  const statusText = isSolving
    ? 'Solving…'
    : summary?.statusLabel || 'Ready';

  return (
    <header className="top-bar">
      <div className="top-bar-group">
        {!presentationMode ? (
          <>
            <button
              type="button"
              className={`btn btn-tool ${toolMode === 'select' ? 'active' : ''}`}
              onClick={() => onChangeTool('select')}
              title="Select & Move (V)"
            >
              <MousePointer2 size={14} />
              <span>Select</span>
              <span className="kbd-chip">V</span>
            </button>
            <button
              type="button"
              className={`btn btn-tool ${toolMode === 'junction' ? 'active' : ''}`}
              onClick={() => onChangeTool('junction')}
              title="Add Junction (J)"
              disabled={activeView !== 'workbench'}
            >
              <CirclePlus size={14} />
              <span>Junction</span>
              <span className="kbd-chip">J</span>
            </button>
            <button
              type="button"
              className={`btn btn-tool ${toolMode === 'road' ? 'active' : ''}`}
              onClick={() => onChangeTool('road')}
              title="Add Directed Road (R)"
              disabled={activeView !== 'workbench'}
            >
              <Route size={14} />
              <span>Road</span>
              <span className="kbd-chip">R</span>
            </button>
            <button
              type="button"
              className={`btn btn-tool ${toolMode === 'sensor' ? 'active' : ''}`}
              onClick={() => onChangeTool('sensor')}
              title="Quick Sensor Entry (S)"
              disabled={activeView !== 'workbench'}
            >
              <Activity size={14} />
              <span>Sensor</span>
              <span className="kbd-chip">S</span>
            </button>

            <div className="top-divider" />

            <button
              type="button"
              className="btn"
              onClick={onAutoLayout}
              disabled={activeView !== 'workbench'}
              title="Arrange network automatically"
            >
              <LayoutGrid size={14} />
              <span>Auto-Layout</span>
            </button>
          </>
        ) : (
          <>
            <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--emerald)' }}>
              FlowMatrix
            </span>
            <div className="top-divider" />
            <label htmlFor="presentation-scenario" className="field-label" style={{ margin: 0 }}>
              Scenario:
            </label>
            <select
              id="presentation-scenario"
              className="text-input"
              style={{ width: 210, height: 32 }}
              value={activeScenarioId || ''}
              onChange={(e) => onSelectScenario(e.target.value)}
            >
              {scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.name} — {sc.subtitle}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      <div className="top-bar-group">
        <div className={`solver-status-pill ${statusTone}`} role="status" aria-live="polite">
          <span className="status-dot" aria-hidden="true" />
          <span>{statusText}</span>
        </div>

        <button
          type="button"
          className={`btn ${inspectorOpen ? 'btn-tool active' : ''}`}
          onClick={onToggleInspector}
          title={inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
          aria-label={inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
        >
          <PanelRight size={14} />
          <span>Inspector</span>
        </button>

        <button
          type="button"
          className={`btn ${presentationMode ? 'btn-tool active' : ''}`}
          onClick={onTogglePresentation}
          title={presentationMode ? 'Exit Presentation Mode (Esc)' : 'Presentation Mode (P)'}
        >
          {presentationMode ? <X size={14} /> : <Presentation size={14} />}
          <span>{presentationMode ? 'Exit' : 'Presentation'}</span>
          <span className="kbd-chip">{presentationMode ? 'Esc' : 'P'}</span>
        </button>

        {!presentationMode && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSolve}
            disabled={isSolving}
          >
            <Play size={13} />
            <span>Solve</span>
          </button>
        )}
      </div>
    </header>
  );
}
