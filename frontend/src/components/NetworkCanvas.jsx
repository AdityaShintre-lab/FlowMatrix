import React, { useCallback, useEffect, useRef, useState } from 'react';
import cytoscape from 'cytoscape';
import cytoscapeDagre from 'cytoscape-dagre';
import { ChevronDown, ChevronUp, Maximize2, Minus, Plus } from 'lucide-react';
import RoadPillOverlay from './RoadPillOverlay.jsx';

cytoscape.use(cytoscapeDagre);

const CY_STYLES = [
  {
    selector: 'node',
    style: {
      width: 44,
      height: 44,
      shape: 'round-rectangle',
      'background-color': '#FFFFFF',
      'border-width': 2,
      'border-color': '#131B17',
      label: 'data(label)',
      color: '#131B17',
      'font-family': 'IBM Plex Mono, monospace',
      'font-size': 11,
      'font-weight': 600,
      'text-valign': 'center',
      'text-halign': 'center',
      'text-wrap': 'wrap',
      'text-max-width': 42,
    },
  },
  {
    selector: 'node.selected-node',
    style: {
      'border-color': '#047857',
      'border-width': 3,
      'background-color': '#ECFDF5',
    },
  },
  {
    selector: 'node.road-source-node',
    style: {
      'border-color': '#047857',
      'border-width': 3,
      'border-style': 'dashed',
      'background-color': '#ECFDF5',
    },
  },
  {
    selector: 'node.conflict-node',
    style: {
      'border-color': '#B91C1C',
      'background-color': '#FEF2F2',
    },
  },
  {
    selector: 'node.highlighted-node',
    style: {
      'border-color': '#B45309',
      'border-width': 3,
      'background-color': '#FFFBEB',
    },
  },
  {
    selector: 'edge',
    style: {
      'curve-style': 'bezier',
      'control-point-step-size': 48,
      'target-arrow-shape': 'triangle',
      'arrow-scale': 1.05,
      width: 3,
      'line-color': '#475569',
      'target-arrow-color': '#475569',
      label: '',
    },
  },
  {
    selector: 'edge.state-measured',
    style: {
      'line-color': '#0F766E',
      'target-arrow-color': '#0F766E',
      width: 3.5,
      'line-style': 'solid',
    },
  },
  {
    selector: 'edge.state-exact',
    style: {
      'line-color': '#047857',
      'target-arrow-color': '#047857',
      width: 3,
      'line-style': 'solid',
    },
  },
  {
    selector: 'edge.state-bounded',
    style: {
      'line-color': '#B45309',
      'target-arrow-color': '#B45309',
      width: 3,
      'line-style': 'dashed',
      'line-dash-pattern': [8, 5],
    },
  },
  {
    selector: 'edge.state-unbounded',
    style: {
      'line-color': '#475569',
      'target-arrow-color': '#475569',
      width: 2.5,
      'line-style': 'dotted',
      'line-dash-pattern': [2, 4],
    },
  },
  {
    selector: 'edge.state-fault',
    style: {
      'line-color': '#B91C1C',
      'target-arrow-color': '#B91C1C',
      width: 3.5,
    },
  },
  {
    selector: 'edge.selected-edge',
    style: {
      width: 4.5,
      'underlay-color': '#047857',
      'underlay-padding': 3,
      'underlay-opacity': 0.22,
    },
  },
  {
    selector: 'edge.highlighted-edge',
    style: {
      'underlay-color': '#B45309',
      'underlay-padding': 4,
      'underlay-opacity': 0.28,
    },
  },
];

function getEdgeClasses(roadAnalysis, isSelected, isHighlighted, isConflict) {
  const classes = [];
  if (roadAnalysis) {
    if (roadAnalysis.provenance === 'measured') classes.push('state-measured');
    else if (roadAnalysis.displayStatus === 'exact') classes.push('state-exact');
    else if (roadAnalysis.displayStatus === 'bounded') classes.push('state-bounded');
    else classes.push('state-unbounded');

    if (
      roadAnalysis.physicalValidity !== 'valid' ||
      roadAnalysis.algebraicStatus === 'inconsistent' ||
      isConflict
    ) {
      classes.push('state-fault');
    }
  } else {
    classes.push('state-unbounded');
  }

  if (isSelected) classes.push('selected-edge');
  if (isHighlighted) classes.push('highlighted-edge');
  return classes.join(' ');
}

function formatJunctionLabel(j) {
  const parts = [j.id];
  const extIn = Number(j.externalInflow || 0);
  const extOut = Number(j.externalOutflow || 0);
  if (extIn > 0) parts.push(`+${extIn}`);
  if (extOut > 0) parts.push(`-${extOut}`);
  return parts.join('\n');
}

function evaluateBezierPoint(p0, p1, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function evaluateBezierNormal(p0, p1, p2, t) {
  const tx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const ty = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  const len = Math.hypot(tx, ty);
  if (len < 1e-4) return { x: 0, y: -1 };
  return { x: -ty / len, y: tx / len };
}

function boxOverlapArea(a, b, padX = 8, padY = 6) {
  const dx = (a.w + b.w) / 2 + padX - Math.abs(a.x - b.x);
  if (dx <= 0) return 0;
  const dy = (a.h + b.h) / 2 + padY - Math.abs(a.y - b.y);
  if (dy <= 0) return 0;
  return dx * dy;
}

function computeNonOverlappingPillLayout(cy, measuredSizes, containerSize) {
  const nextPositions = {};
  const placedBoxes = [];

  const nodeSize = 44 * cy.zoom();
  const nodeBoxes = cy.nodes().map((node) => {
    const pos = node.renderedPosition();
    return { x: pos.x, y: pos.y, w: nodeSize, h: nodeSize };
  });

  // Deterministic order by edge ID prevents flicker across renders
  const edges = cy.edges().slice().sort((a, b) => a.id().localeCompare(b.id()));
  const tOnCurve = [0.5, 0.36, 0.64, 0.27, 0.73];
  const tWithOffset = [0.5, 0.38, 0.62];
  const perpOffsets = [22, -22, 40, -40, 58, -58];

  // Cytoscape only exposes edge geometry in model coordinates, so convert to screen pixels.
  const zoom = cy.zoom();
  const pan = cy.pan();
  const toRendered = (pt) =>
    pt ? { x: pt.x * zoom + pan.x, y: pt.y * zoom + pan.y } : null;

  // Pass 1: read each edge's screen-space geometry (a quadratic Bezier: start, control, end).
  const geometry = {};
  edges.forEach((edge) => {
    const mid = toRendered(edge.midpoint());
    if (!mid || !Number.isFinite(mid.x) || !Number.isFinite(mid.y)) return;

    const p0 = toRendered(edge.sourceEndpoint());
    const p2 = toRendered(edge.targetEndpoint());
    const span = p0 && p2 ? Math.hypot(p2.x - p0.x, p2.y - p0.y) : 0;
    const isValidCurve =
      p0 &&
      p2 &&
      Number.isFinite(p0.x) &&
      Number.isFinite(p2.x) &&
      span >= 4 &&
      !edge.isLoop();

    // Recover quadratic Bezier control point from midpoint M = 0.25*P0 + 0.5*P1 + 0.25*P2
    const p1 = isValidCurve
      ? { x: 2 * mid.x - 0.5 * (p0.x + p2.x), y: 2 * mid.y - 0.5 * (p0.y + p2.y) }
      : mid;

    // Sample points along the edge so other roads' pills can avoid sitting on this line.
    const samples = [];
    if (isValidCurve) {
      for (let i = 0; i <= 16; i += 1) samples.push(evaluateBezierPoint(p0, p1, p2, i / 16));
    } else {
      samples.push(mid);
    }
    geometry[edge.id()] = { mid, p0, p1, p2, isValidCurve, samples };
  });

  // Pass 2: place pills one road at a time, avoiding pills, junctions, and other roads.
  edges.forEach((edge) => {
    const geo = geometry[edge.id()];
    if (!geo) return;
    const { mid, p0, p1, p2, isValidCurve } = geo;
    const size = measuredSizes[edge.id()] || { width: 108, height: 28 };
    const candidates = [];

    if (isValidCurve) {
      for (const t of tOnCurve) {
        const pt = evaluateBezierPoint(p0, p1, p2, t);
        candidates.push({ x: pt.x, y: pt.y, anchorX: pt.x, anchorY: pt.y, t, offset: 0 });
      }
      for (const offset of perpOffsets) {
        for (const t of tWithOffset) {
          const anchor = evaluateBezierPoint(p0, p1, p2, t);
          const normal = evaluateBezierNormal(p0, p1, p2, t);
          candidates.push({
            x: anchor.x + normal.x * offset,
            y: anchor.y + normal.y * offset,
            anchorX: anchor.x,
            anchorY: anchor.y,
            t,
            offset,
          });
        }
      }
    } else {
      for (const offset of [0, 24, -24, 44, -44]) {
        candidates.push({
          x: mid.x,
          y: mid.y + offset,
          anchorX: mid.x,
          anchorY: mid.y,
          t: 0.5,
          offset,
        });
      }
    }

    let best = candidates[0];
    let bestScore = Number.POSITIVE_INFINITY;

    for (const cand of candidates) {
      const box = { x: cand.x, y: cand.y, w: size.width, h: size.height };
      let overlap = 0;

      for (const placed of placedBoxes) {
        overlap += boxOverlapArea(box, placed, 8, 6);
      }
      for (const nBox of nodeBoxes) {
        overlap += boxOverlapArea(box, nBox, 6, 6) * 1.5;
      }
      // A pill sitting on a different road's line is ambiguous, so count those too
      for (const other of edges) {
        if (other.id() === edge.id() || !geometry[other.id()]) continue;
        for (const pt of geometry[other.id()].samples) {
          if (
            Math.abs(pt.x - box.x) < box.w / 2 + 4 &&
            Math.abs(pt.y - box.y) < box.h / 2 + 4
          ) {
            overlap += 12;
          }
        }
      }

      // Soft preference to keep pills within canvas bounds when possible
      let outPenalty = 0;
      if (containerSize.width > 0 && containerSize.height > 0) {
        if (cand.x - size.width / 2 < 6 || cand.x + size.width / 2 > containerSize.width - 6) {
          outPenalty += 250;
        }
        if (cand.y - size.height / 2 < 6 || cand.y + size.height / 2 > containerSize.height - 6) {
          outPenalty += 250;
        }
      }

      const distPenalty = Math.abs(cand.t - 0.5) * 30 + Math.abs(cand.offset) * 0.8;
      const score = overlap * 100 + outPenalty + distPenalty;

      if (score < bestScore) {
        bestScore = score;
        best = cand;
        if (overlap === 0 && outPenalty === 0 && cand.t === 0.5 && cand.offset === 0) {
          break;
        }
      }
    }

    // Keep the pill fully inside the canvas (a dotted leader line still points to its road)
    if (containerSize.width > size.width + 12) {
      best = {
        ...best,
        x: Math.min(Math.max(best.x, size.width / 2 + 6), containerSize.width - size.width / 2 - 6),
      };
    }

    placedBoxes.push({ x: best.x, y: best.y, w: size.width, h: size.height });
    nextPositions[edge.id()] = {
      x: best.x,
      y: best.y,
      anchorX: best.anchorX,
      anchorY: best.anchorY,
      leader: Math.hypot(best.x - best.anchorX, best.y - best.anchorY) > 14,
    };
  });

  return nextPositions;
}

export default function NetworkCanvas({
  graph,
  analysis,
  toolMode,
  selection,
  highlightedJunctionId,
  highlightedRoadIds,
  layoutNonce,
  autoLayoutNonce,
  presentationMode,
  onSelect,
  onAddJunction,
  onAddRoad,
  onMoveJunction,
  onBatchMoveJunctions,
  onUpdateRoadMeasurement,
}) {
  const containerRef = useRef(null);
  const cyRef = useRef(null);
  const rafRef = useRef(null);
  const pillSizesRef = useRef({});
  const graphDataRef = useRef(graph);
  const layoutSignatureRef = useRef('');
  const flowSignatureRef = useRef('');

  const [pillPositions, setPillPositions] = useState({});
  const [flowPaths, setFlowPaths] = useState([]);
  const [motionEnabled, setMotionEnabled] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const [zoomPct, setZoomPct] = useState(100);
  // Legend starts collapsed on narrower screens so it does not cover junctions
  const [legendOpen, setLegendOpen] = useState(() => window.innerWidth >= 1536);
  const [roadSourceId, setRoadSourceId] = useState(null);
  const [sensorEditRoadId, setSensorEditRoadId] = useState(null);

  // Refs prevent stale closures inside Cytoscape imperative event listeners
  const toolModeRef = useRef(toolMode);
  const roadSourceRef = useRef(roadSourceId);
  const callbacksRef = useRef({
    onSelect,
    onAddJunction,
    onAddRoad,
    onMoveJunction,
    onBatchMoveJunctions,
  });

  useEffect(() => {
    graphDataRef.current = graph;
  }, [graph]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMotionEnabled(!query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    toolModeRef.current = toolMode;
    if (toolMode !== 'road') setRoadSourceId(null);
    if (toolMode !== 'sensor') setSensorEditRoadId(null);
  }, [toolMode]);

  useEffect(() => {
    roadSourceRef.current = roadSourceId;
  }, [roadSourceId]);

  useEffect(() => {
    callbacksRef.current = {
      onSelect,
      onAddJunction,
      onAddRoad,
      onMoveJunction,
      onBatchMoveJunctions,
    };
  }, [onSelect, onAddJunction, onAddRoad, onMoveJunction, onBatchMoveJunctions]);

  const syncOverlayPositions = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const cy = cyRef.current;
      const el = containerRef.current;
      if (!cy || !el) return;
      const rect = { width: el.clientWidth, height: el.clientHeight };
      const pan = cy.pan();
      const signatureParts = [
        cy.zoom().toFixed(4), pan.x.toFixed(1), pan.y.toFixed(1),
        rect.width, rect.height,
      ];
      cy.nodes().forEach((node) => {
        const p = node.position();
        signatureParts.push(`${node.id()}@${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      });
      cy.edges().forEach((edge) => signatureParts.push(
        `${edge.id()}>${edge.source().id()}>${edge.target().id()}`
      ));
      Object.keys(pillSizesRef.current).sort().forEach((id) => {
        const size = pillSizesRef.current[id];
        signatureParts.push(`${id}:${size.width}x${size.height}`);
      });
      const signature = signatureParts.join('|');
      if (signature !== layoutSignatureRef.current) {
        const positions = computeNonOverlappingPillLayout(cy, pillSizesRef.current, rect);
        if (Object.keys(positions).length === cy.edges().length) {
          layoutSignatureRef.current = signature;
        }
        setCanvasSize((prev) =>
          prev.width === rect.width && prev.height === rect.height ? prev : rect
        );
        setPillPositions(positions);
      }
      const zoom = cy.zoom();
      const panNow = cy.pan();
      const toScreen = (point) => point && ({
        x: point.x * zoom + panNow.x,
        y: point.y * zoom + panNow.y,
      });
      const paths = graphDataRef.current.roads.flatMap((road) => {
        const edge = cy.getElementById(road.id);
        if (!edge.length) return [];
        const start = toScreen(edge.sourceEndpoint());
        const end = toScreen(edge.targetEndpoint());
        const middle = toScreen(edge.midpoint());
        if (!start || !end || !middle) return [];
        const span = Math.hypot(end.x - start.x, end.y - start.y);
        const curved = span >= 4 && !edge.isLoop();
        // Use Cytoscape's own quadratic geometry so animated particles follow the
        // same curved lane as the visible directed edge (including reverse roads).
        const control = curved ? {
          x: 2 * middle.x - (start.x + end.x) / 2,
          y: 2 * middle.y - (start.y + end.y) / 2,
        } : null;
        return [{
          id: road.id,
          d: curved
            ? `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`
            : `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
          tone: road.measuredFlow !== null && road.measuredFlow !== undefined ? 'measured' : 'derived',
        }];
      });
      const flowSignature = paths.map(({ id, d, tone }) => `${id}:${d}:${tone}`).join('|');
      if (flowSignature !== flowSignatureRef.current) {
        flowSignatureRef.current = flowSignature;
        setFlowPaths(paths);
      }
      setZoomPct(Math.round(cy.zoom() * 100));
    });
  }, []);

  const handlePillSizesChange = useCallback(
    (nextSizes) => {
      pillSizesRef.current = nextSizes;
      syncOverlayPositions();
    },
    [syncOverlayPositions]
  );

  // Initialize Cytoscape once
  useEffect(() => {
    const cy = cytoscape({
      container: containerRef.current,
      style: CY_STYLES,
      minZoom: 0.3,
      maxZoom: 2.5,
      wheelSensitivity: 0.2,
      boxSelectionEnabled: false,
    });
    cyRef.current = cy;

    cy.on('pan zoom position render resize layoutstop', syncOverlayPositions);

    cy.on('tap', (evt) => {
      const mode = toolModeRef.current;
      if (evt.target === cy) {
        setSensorEditRoadId(null);
        if (mode === 'junction') {
          callbacksRef.current.onAddJunction(evt.position);
        } else {
          setRoadSourceId(null);
          callbacksRef.current.onSelect({ type: null, id: null });
        }
        return;
      }

      if (evt.target.isNode && evt.target.isNode()) {
        const jId = evt.target.id();
        setSensorEditRoadId(null);
        if (mode === 'road') {
          const src = roadSourceRef.current;
          if (!src) {
            setRoadSourceId(jId);
          } else if (src !== jId) {
            callbacksRef.current.onAddRoad(src, jId);
            setRoadSourceId(null);
          } else {
            setRoadSourceId(null);
          }
          return;
        }
        callbacksRef.current.onSelect({ type: 'junction', id: jId });
        return;
      }

      if (evt.target.isEdge && evt.target.isEdge()) {
        const rId = evt.target.id();
        callbacksRef.current.onSelect({ type: 'road', id: rId });
        if (mode === 'sensor') {
          setSensorEditRoadId(rId);
        }
      }
    });

    cy.on('dragfree', 'node', (evt) => {
      const node = evt.target;
      callbacksRef.current.onMoveJunction(node.id(), node.position());
    });

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setRoadSourceId(null);
        setSensorEditRoadId(null);
      } else if (e.key === '1' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        cy.fit(undefined, 60);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    const resizeObserver = new ResizeObserver(() => {
      cy.resize();
      syncOverlayPositions();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      cy.destroy();
      cyRef.current = null;
    };
  }, [syncOverlayPositions]);

  // Synchronize graph topology, analysis classes, and selection into Cytoscape
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    const conflictJunctions = new Set(
      analysis?.math?.contradiction?.participatingJunctionIds || []
    );
    const conflictRoads = new Set(
      analysis?.math?.contradiction?.participatingRoadIds || []
    );

    const nodeIds = new Set(graph.junctions.map((j) => j.id));
    const edgeIds = new Set(graph.roads.map((r) => r.id));

    cy.batch(() => {
      cy.edges().forEach((e) => {
        if (!edgeIds.has(e.id())) e.remove();
      });
      cy.nodes().forEach((n) => {
        if (!nodeIds.has(n.id())) n.remove();
      });

      graph.junctions.forEach((j, idx) => {
        const classes = [];
        if (selection?.type === 'junction' && selection.id === j.id) {
          classes.push('selected-node');
        }
        if (roadSourceId === j.id) classes.push('road-source-node');
        if (conflictJunctions.has(j.id)) classes.push('conflict-node');
        if (highlightedJunctionId === j.id) classes.push('highlighted-node');

        const existing = cy.getElementById(j.id);
        const label = formatJunctionLabel(j);
        if (existing.length > 0) {
          existing.data('label', label);
          existing.classes(classes.join(' '));
        } else {
          cy.add({
            group: 'nodes',
            data: { id: j.id, label },
            position: {
              x: typeof j.x === 'number' ? j.x : 140 + (idx % 4) * 180,
              y: typeof j.y === 'number' ? j.y : 140 + Math.floor(idx / 4) * 160,
            },
            classes: classes.join(' '),
          });
        }
      });

      graph.roads.forEach((r) => {
        const roadAnalysis = analysis?.roads?.[r.id];
        const isSelected = selection?.type === 'road' && selection.id === r.id;
        const isHighlighted = Boolean(highlightedRoadIds?.has(r.id));
        const classes = getEdgeClasses(
          roadAnalysis,
          isSelected,
          isHighlighted,
          conflictRoads.has(r.id)
        );

        const existing = cy.getElementById(r.id);
        if (existing.length > 0) {
          existing.classes(classes);
        } else {
          cy.add({
            group: 'edges',
            data: { id: r.id, source: r.from, target: r.to },
            classes,
          });
        }
      });
    });

    cy.nodes().grabbable(!presentationMode);
    syncOverlayPositions();
  }, [
    graph,
    analysis,
    selection,
    roadSourceId,
    highlightedJunctionId,
    highlightedRoadIds,
    presentationMode,
    syncOverlayPositions,
  ]);

  // Refit & apply explicit scenario coordinates when loading a scenario
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || layoutNonce === 0) return;
    cy.batch(() => {
      graph.junctions.forEach((j) => {
        const node = cy.getElementById(j.id);
        if (node.length > 0 && typeof j.x === 'number' && typeof j.y === 'number') {
          node.position({ x: j.x, y: j.y });
        }
      });
    });
    cy.fit(undefined, 70);
    syncOverlayPositions();
  }, [layoutNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  // Run Dagre auto-layout on demand
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || autoLayoutNonce === 0 || cy.nodes().length === 0) return;
    const layout = cy.layout({
      name: 'dagre',
      rankDir: 'LR',
      nodeSep: 70,
      rankSep: 120,
      padding: 60,
      animate: false,
    });
    layout.run();
    const updated = {};
    cy.nodes().forEach((n) => {
      updated[n.id()] = n.position();
    });
    callbacksRef.current.onBatchMoveJunctions(updated);
    cy.fit(undefined, 70);
    syncOverlayPositions();
  }, [autoLayoutNonce, syncOverlayPositions]);

  const handlePillClick = (roadId) => {
    onSelect({ type: 'road', id: roadId });
    if (toolMode === 'sensor' && !presentationMode) {
      setSensorEditRoadId(roadId);
    }
  };

  return (
    <div className="canvas-wrapper">
      <div ref={containerRef} className="cy-container" />

      <svg
        className={`flow-effects ${motionEnabled ? 'motion-on' : 'motion-off'}`}
        width={canvasSize.width}
        height={canvasSize.height}
        viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
        aria-hidden="true"
      >
        <defs>
          <filter id="flow-glow"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {flowPaths.map((path) => (
          <g key={path.id} className={`flow-path-group ${path.tone}`}>
            <path id={`flow-path-${path.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`} d={path.d} className="flow-path-shadow" />
            <path d={path.d} className="flow-path-core" />
            {motionEnabled && (
              <>
                <circle r="3.4" className="flow-particle">
                  <animateMotion dur="2.8s" repeatCount="indefinite">
                    <mpath href={`#flow-path-${path.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`} />
                  </animateMotion>
                </circle>
                <circle r="2.2" className="flow-particle secondary">
                  <animateMotion dur="2.8s" begin="-1.4s" repeatCount="indefinite">
                    <mpath href={`#flow-path-${path.id.replace(/[^a-zA-Z0-9_-]/g, '-')}`} />
                  </animateMotion>
                </circle>
              </>
            )}
          </g>
        ))}
      </svg>

      <RoadPillOverlay
        roads={graph.roads}
        pillPositions={pillPositions}
        canvasSize={canvasSize}
        analysis={analysis}
        selection={selection}
        highlightedRoadIds={highlightedRoadIds}
        onSelectRoad={handlePillClick}
        onMeasurePillSizes={handlePillSizesChange}
        sensorEditRoadId={sensorEditRoadId}
        onCloseSensorEdit={() => setSensorEditRoadId(null)}
        onCommitSensorMeasurement={onUpdateRoadMeasurement}
        presentationMode={presentationMode}
      />

      {!presentationMode && toolMode !== 'select' && (
        <div className="canvas-hint-bar">
          {toolMode === 'junction' && 'Click empty canvas to place a new Junction'}
          {toolMode === 'road' &&
            (roadSourceId
              ? `Select destination junction from ${roadSourceId} (Esc to cancel)`
              : 'Click source junction to start a directed Road')}
          {toolMode === 'sensor' && 'Click any road or pill to enter a sensor measurement'}
        </div>
      )}

      {graph.junctions.length === 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            pointerEvents: 'none',
            zIndex: 4,
          }}
        >
          <div className="card" style={{ maxWidth: 340, textAlign: 'center', pointerEvents: 'auto' }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>Empty Network Canvas</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Place a Junction [J] or select one of the four Sample Scenarios in the left rail.
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Road-State Legend */}
      <div className={`canvas-legend ${legendOpen ? '' : 'collapsed'}`}>
        <button
          type="button"
          className="legend-toggle"
          onClick={() => setLegendOpen((v) => !v)}
        >
          <span>Road State Legend</span>
          {legendOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {legendOpen && (
          <div className="legend-items">
            <div className="legend-row">
              <span className="legend-stroke" style={{ borderTop: '3.5px solid #0F766E' }} />
              <span>Measured (Sensor)</span>
            </div>
            <div className="legend-row">
              <span className="legend-stroke" style={{ borderTop: '3px solid #047857' }} />
              <span>Derived Exact (RREF)</span>
            </div>
            <div className="legend-row">
              <span className="legend-stroke" style={{ borderTop: '3px dashed #B45309' }} />
              <span>Bounded (HiGHS LP)</span>
            </div>
            <div className="legend-row">
              <span className="legend-stroke" style={{ borderTop: '2.5px dotted #475569' }} />
              <span>Unbounded</span>
            </div>
            <div className="legend-row">
              <span className="legend-stroke" style={{ borderTop: '3.5px solid #B91C1C' }} />
              <span>Physical Fault / Conflict</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-left Canvas Controls */}
      <div className="canvas-controls" aria-label="Canvas zoom controls">
        <button
          type="button"
          className="canvas-ctrl-btn"
          onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.85)}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus size={14} />
        </button>
        <span className="mono" style={{ fontSize: 11.5, minWidth: 42, textAlign: 'center' }}>
          {zoomPct}%
        </span>
        <button
          type="button"
          className="canvas-ctrl-btn"
          onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.15)}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          className="canvas-ctrl-btn"
          onClick={() => cyRef.current?.fit(undefined, 70)}
          title="Fit network to screen (1)"
          aria-label="Fit network to screen"
        >
          <Maximize2 size={13} />
          <span>Fit</span>
        </button>
        <button
          type="button"
          className={`canvas-ctrl-btn flow-toggle ${motionEnabled ? 'active' : ''}`}
          onClick={() => setMotionEnabled((enabled) => !enabled)}
          aria-pressed={motionEnabled}
          title="Toggle animated directional traffic paths"
        >
          <span>{motionEnabled ? 'Flow On' : 'Flow Off'}</span>
        </button>
      </div>
    </div>
  );
}
