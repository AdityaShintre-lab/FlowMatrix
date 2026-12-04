import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  analyzeNetwork,
  fetchScenarioById,
  fetchScenarios,
} from './api/solverClient.js';
import LeftNavRail from './components/LeftNavRail.jsx';
import TopActionBar from './components/TopActionBar.jsx';
import NetworkCanvas from './components/NetworkCanvas.jsx';
import ResultsTable from './components/ResultsTable.jsx';
import RightInspector from './components/RightInspector.jsx';
import MathDrawer from './components/MathDrawer.jsx';

function nextSequentialId(items, prefix) {
  let maxNum = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  items.forEach((item) => {
    const m = re.exec(item.id);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  });
  return `${prefix}${maxNum + 1}`;
}

export default function App() {
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [activeView, setActiveView] = useState('workbench'); // 'workbench' | 'table'
  const [toolMode, setToolMode] = useState('select'); // 'select' | 'junction' | 'road' | 'sensor'
  const [presentationMode, setPresentationMode] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const [scenarios, setScenarios] = useState([]);
  const [activeScenarioId, setActiveScenarioId] = useState('balanced-grid');

  // Split structural/solver data from layout positions so dragging never triggers /api/analyze
  const [graph, setGraph] = useState({ junctions: [], roads: [] });
  const [solverTrigger, setSolverTrigger] = useState(0);
  const [layoutNonce, setLayoutNonce] = useState(0);
  const [autoLayoutNonce, setAutoLayoutNonce] = useState(0);

  const [analysis, setAnalysis] = useState(null);
  const [isSolving, setIsSolving] = useState(false);
  const [apiError, setApiError] = useState(null);

  const [selection, setSelection] = useState({ type: null, id: null });
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const [drawerTab, setDrawerTab] = useState('equations');
  // On tablet/phone widths the inspector covers the graph, so start with it closed
  const [inspectorOpen, setInspectorOpen] = useState(() => window.innerWidth >= 1024);

  const [highlightedJunctionId, setHighlightedJunctionId] = useState(null);
  const [highlightedRoadIds, setHighlightedRoadIds] = useState(() => new Set());
  const [pinnedEquationKey, setPinnedEquationKey] = useState(null);

  const graphRef = useRef(graph);
  useEffect(() => {
    graphRef.current = graph;
  }, [graph]);

  const abortRef = useRef(null);

  const runAnalysis = useCallback(async (targetGraph) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsSolving(true);
    setApiError(null);
    try {
      const payload = {
        junctions: targetGraph.junctions.map(({ id, externalInflow, externalOutflow }) => ({
          id,
          externalInflow: externalInflow ?? 0,
          externalOutflow: externalOutflow ?? 0,
        })),
        roads: targetGraph.roads.map(({ id, from, to, measuredFlow, capacity }) => ({
          id,
          from,
          to,
          measuredFlow: measuredFlow ?? null,
          capacity: capacity ?? null,
        })),
      };
      const result = await analyzeNetwork(payload, controller.signal);
      setAnalysis(result);
    } catch (err) {
      if (err.name === 'AbortError') return;
      setApiError(err.message || 'Failed to reach FlowMatrix Flask solver.');
    } finally {
      if (abortRef.current === controller) {
        setIsSolving(false);
      }
    }
  }, []);

  const loadScenario = useCallback(async (scenarioId) => {
    try {
      setApiError(null);
      const data = await fetchScenarioById(scenarioId);
      const nextGraph = {
        junctions: data.junctions || [],
        roads: data.roads || [],
      };
      setActiveScenarioId(scenarioId);
      setGraph(nextGraph);
      setSelection({ type: null, id: null });
      setLayoutNonce((n) => n + 1);
      setSolverTrigger((n) => n + 1);
    } catch (err) {
      setApiError(err.message || 'Could not load scenario from Flask backend.');
    }
  }, []);

  // Load scenario list + default Balanced Grid on initial mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const data = await fetchScenarios();
        if (!mounted) return;
        const list = data.scenarios || [];
        setScenarios(list);
        if (list.length > 0) {
          await loadScenario(list[0].id);
        }
      } catch (err) {
        if (mounted) {
          setApiError(
            err.message || 'Unable to connect to Flask API. Ensure backend is running on port 5000.'
          );
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadScenario]);

  // Debounced auto-solve only when topology or measurements change (solverTrigger)
  useEffect(() => {
    if (solverTrigger === 0) return;
    const timer = setTimeout(() => {
      runAnalysis(graphRef.current);
    }, 220);
    return () => clearTimeout(timer);
  }, [solverTrigger, runAnalysis]);

  // Equation highlights belong to one exact graph/measurement state.
  // Clear them whenever that state changes to avoid stale highlights.
  useEffect(() => {
    setPinnedEquationKey(null);
    setHighlightedJunctionId(null);
    setHighlightedRoadIds(new Set());
  }, [solverTrigger, activeScenarioId]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        return;
      }
      if (e.key === 'Escape') {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (presentationMode) setPresentationMode(false);
        else setSelection({ type: null, id: null });
        return;
      }
      if (e.key === '?') {
        setShortcutsOpen((v) => !v);
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'p') {
        setPresentationMode((v) => !v);
        return;
      }
      if (presentationMode) return;
      if (lower === 'v') setToolMode('select');
      else if (lower === 'j') setToolMode('junction');
      else if (lower === 'r') setToolMode('road');
      else if (lower === 's') setToolMode('sensor');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presentationMode, shortcutsOpen]);

  // Graph mutations
  // Keep state updaters pure: React StrictMode may invoke updater functions more than once.
  const handleAddJunction = useCallback((pos) => {
    const current = graphRef.current;
    const id = nextSequentialId(current.junctions, 'J');
    const next = {
      ...current,
      junctions: [...current.junctions, {
        id, externalInflow: 0, externalOutflow: 0, x: pos.x, y: pos.y,
      }],
    };
    graphRef.current = next;
    setGraph(next);
    setSelection({ type: 'junction', id });
    setActiveScenarioId(null);
    setSolverTrigger((n) => n + 1);
  }, []);

  const handleAddRoad = useCallback((fromId, toId) => {
    const current = graphRef.current;
    const id = nextSequentialId(current.roads, 'R');
    const next = {
      ...current,
      roads: [...current.roads, {
        id, from: fromId, to: toId, measuredFlow: null, capacity: null,
      }],
    };
    graphRef.current = next;
    setGraph(next);
    setSelection({ type: 'road', id });
    setActiveScenarioId(null);
    setSolverTrigger((n) => n + 1);
  }, []);

  // Position-only updates DO NOT increment solverTrigger
  const handleMoveJunction = useCallback((jId, pos) => {
    setGraph((prev) => ({
      ...prev,
      junctions: prev.junctions.map((j) =>
        j.id === jId ? { ...j, x: pos.x, y: pos.y } : j
      ),
    }));
  }, []);

  const handleBatchMoveJunctions = useCallback((posMap) => {
    setGraph((prev) => ({
      ...prev,
      junctions: prev.junctions.map((j) =>
        posMap[j.id] ? { ...j, x: posMap[j.id].x, y: posMap[j.id].y } : j
      ),
    }));
  }, []);

  const handleUpdateRoadMeasurement = useCallback((roadId, value) => {
    setGraph((prev) => ({
      ...prev,
      roads: prev.roads.map((r) =>
        r.id === roadId ? { ...r, measuredFlow: value } : r
      ),
    }));
    setSolverTrigger((n) => n + 1);
  }, []);

  const handleUpdateRoadCapacity = useCallback((roadId, value) => {
    setGraph((prev) => ({
      ...prev,
      roads: prev.roads.map((r) =>
        r.id === roadId ? { ...r, capacity: value } : r
      ),
    }));
    setSolverTrigger((n) => n + 1);
  }, []);

  const handleDeleteRoad = useCallback((roadId) => {
    setGraph((prev) => ({
      ...prev,
      roads: prev.roads.filter((r) => r.id !== roadId),
    }));
    setSelection({ type: null, id: null });
    setSolverTrigger((n) => n + 1);
  }, []);

  const handleUpdateJunctionFlows = useCallback((jId, patch) => {
    setGraph((prev) => ({
      ...prev,
      junctions: prev.junctions.map((j) =>
        j.id === jId ? { ...j, ...patch } : j
      ),
    }));
    setSolverTrigger((n) => n + 1);
  }, []);

  const handleDeleteJunction = useCallback((jId) => {
    setGraph((prev) => ({
      junctions: prev.junctions.filter((j) => j.id !== jId),
      roads: prev.roads.filter((r) => r.from !== jId && r.to !== jId),
    }));
    setSelection({ type: null, id: null });
    setSolverTrigger((n) => n + 1);
  }, []);

  const handleHoverEquation = useCallback((jId, roadIds) => {
    if (pinnedEquationKey) return;
    setHighlightedJunctionId(jId);
    setHighlightedRoadIds(new Set(roadIds || []));
  }, [pinnedEquationKey]);

  const handlePinEquation = useCallback((equation) => {
    if (!equation) {
      setPinnedEquationKey(null);
      setHighlightedJunctionId(null);
      setHighlightedRoadIds(new Set());
      return;
    }
    const key = `${equation.sourceType}-${equation.sourceId}`;
    if (pinnedEquationKey === key) {
      setPinnedEquationKey(null);
      setHighlightedJunctionId(null);
      setHighlightedRoadIds(new Set());
      return;
    }
    setPinnedEquationKey(key);
    setHighlightedJunctionId(equation.sourceType === 'junction' ? equation.sourceId : null);
    setHighlightedRoadIds(new Set(equation.incidentRoadIds || []));
  }, [pinnedEquationKey]);

  return (
    <div className="app-shell">
      {!presentationMode && (
        <LeftNavRail
          collapsed={railCollapsed}
          onToggleCollapse={() => setRailCollapsed((v) => !v)}
          activeView={activeView}
          onChangeView={setActiveView}
          scenarios={scenarios}
          activeScenarioId={activeScenarioId}
          onSelectScenario={loadScenario}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      )}

      <div className="main-column">
        <div className="mobile-banner">
          Desktop recommended for network editing.
        </div>

        <TopActionBar
          toolMode={toolMode}
          onChangeTool={setToolMode}
          onAutoLayout={() => setAutoLayoutNonce((n) => n + 1)}
          onSolve={() => runAnalysis(graphRef.current)}
          isSolving={isSolving}
          analysis={analysis}
          presentationMode={presentationMode}
          onTogglePresentation={() => setPresentationMode((v) => !v)}
          scenarios={scenarios}
          activeScenarioId={activeScenarioId}
          onSelectScenario={loadScenario}
          activeView={activeView}
          inspectorOpen={inspectorOpen}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
        />

        {apiError && (
          <div className="api-error-banner" role="alert">
            <span>{apiError}</span>
            <button
              type="button"
              className="btn"
              onClick={() => runAnalysis(graphRef.current)}
            >
              Retry
            </button>
          </div>
        )}

        <div className="workspace-split">
          <div className="center-workspace">
            {activeView === 'workbench' ? (
              <NetworkCanvas
                graph={graph}
                analysis={analysis}
                toolMode={toolMode}
                selection={selection}
                highlightedJunctionId={highlightedJunctionId}
                highlightedRoadIds={highlightedRoadIds}
                layoutNonce={layoutNonce}
                autoLayoutNonce={autoLayoutNonce}
                presentationMode={presentationMode}
                onSelect={setSelection}
                onAddJunction={handleAddJunction}
                onAddRoad={handleAddRoad}
                onMoveJunction={handleMoveJunction}
                onBatchMoveJunctions={handleBatchMoveJunctions}
                onUpdateRoadMeasurement={handleUpdateRoadMeasurement}
              />
            ) : (
              <ResultsTable
                graph={graph}
                analysis={analysis}
                selection={selection}
                onSelectRoad={(id) => setSelection({ type: 'road', id })}
              />
            )}
          </div>

          <RightInspector
            collapsed={!inspectorOpen}
            graph={graph}
            analysis={analysis}
            selection={selection}
            presentationMode={presentationMode}
            onClearSelection={() => setSelection({ type: null, id: null })}
            onSelectRoad={(id) => setSelection({ type: 'road', id })}
            onUpdateRoadMeasurement={handleUpdateRoadMeasurement}
            onUpdateRoadCapacity={handleUpdateRoadCapacity}
            onDeleteRoad={handleDeleteRoad}
            onUpdateJunctionFlows={handleUpdateJunctionFlows}
            onDeleteJunction={handleDeleteJunction}
            onOpenContradictionDrawer={() => {
              setDrawerTab('matrix');
              setDrawerExpanded(true);
            }}
          />
        </div>

        <MathDrawer
          expanded={drawerExpanded}
          onToggleExpand={() => setDrawerExpanded((v) => !v)}
          activeTab={drawerTab}
          onChangeTab={setDrawerTab}
          analysis={analysis}
          onHoverEquation={handleHoverEquation}
          onPinEquation={handlePinEquation}
          pinnedEquationKey={pinnedEquationKey}
        />
      </div>

      {shortcutsOpen && (
        <div
          className="modal-backdrop"
          onClick={() => setShortcutsOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-title"
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="shortcuts-title" style={{ margin: '0 0 12px', fontSize: 16 }}>
              Keyboard Shortcuts
            </h2>
            {[
              ['V', 'Select & Drag tool'],
              ['J', 'Place Junction tool'],
              ['R', 'Draw Directed Road tool'],
              ['S', 'Quick Sensor Measurement tool'],
              ['1', 'Fit network to screen'],
              ['P', 'Toggle Presentation Mode'],
              ['Esc', 'Cancel active tool / Exit Presentation Mode'],
              ['?', 'Toggle this shortcuts dialog'],
            ].map(([key, desc]) => (
              <div key={key} className="dimension-row">
                <span>{desc}</span>
                <span className="kbd-chip">{key}</span>
              </div>
            ))}
            <div style={{ marginTop: 14, textAlign: 'right' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setShortcutsOpen(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
