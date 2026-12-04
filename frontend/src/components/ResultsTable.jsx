import React, { useMemo, useState } from 'react';

function formatRange(bounds) {
  if (!bounds) return '—';
  const fmt = (n) => (n === null || n === undefined ? '∞' : Number(n.toFixed(4)).toString());
  return `${bounds.unboundedLow ? '-∞' : fmt(bounds.min)} – ${
    bounds.unboundedHigh ? '∞' : fmt(bounds.max)
  } v/h`;
}

export default function ResultsTable({
  graph,
  analysis,
  selection,
  onSelectRoad,
}) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const rows = useMemo(() => {
    return graph.roads
      .map((road) => {
        const info = analysis?.roads?.[road.id] || null;
        return { road, info };
      })
      .filter(({ road, info }) => {
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          const match =
            road.id.toLowerCase().includes(q) ||
            road.from.toLowerCase().includes(q) ||
            road.to.toLowerCase().includes(q);
          if (!match) return false;
        }
        if (statusFilter !== 'all' && info) {
          if (statusFilter === 'fault') return info.physicalValidity !== 'valid';
          return info.displayStatus === statusFilter;
        }
        return true;
      });
  }, [graph.roads, analysis, query, statusFilter]);

  return (
    <section className="results-view" aria-label="Road Results Table">
      <div className="results-toolbar">
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Network Results Table</h2>
          <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            Each road’s measurement, mathematical result, possible range and physical check.
          </div>
          {analysis?.summary?.systemStatus === 'inconsistent' && (
            <div className="results-warning" role="alert">
              The network is inconsistent. No calculated road flow is valid until the conflicting measurements or junction inputs are corrected.
            </div>
          )}
        </div>

        <div className="top-bar-group">
          <input
            type="search"
            className="text-input"
            style={{ width: 190 }}
            placeholder="Filter ID or junction…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter roads"
          />
          <select
            className="text-input"
            style={{ width: 160 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="all">All Roads</option>
            <option value="exact">Exactly known</option>
            <option value="bounded">Limited range</option>
            <option value="unbounded">No finite range</option>
            <option value="fault">Physical problems</option>
          </select>
        </div>
      </div>

      <div className="table-scroll">
        <table className="results-table">
          <thead>
            <tr>
              <th>Road</th>
              <th>Route</th>
              <th>Source</th>
              <th>Math result</th>
              <th>Possible range</th>
              <th>Physical check</th>
              <th>Flow / range</th>
              <th>Method</th>
              <th>Capacity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ road, info }) => {
              const isSelected = selection?.type === 'road' && selection.id === road.id;
              const flowText =
                info?.exactValue !== null && info?.exactValue !== undefined
                  ? `${info.exactValue} v/h`
                  : info?.bounds
                  ? formatRange(info.bounds)
                  : info?.parametricExpr || '—';
              const methodText =
                info?.algebraicStatus === 'exact'
                  ? 'Exact Fraction RREF'
                  : info?.bounds
                  ? info.bounds.method
                  : info?.algebraicStatus === 'inconsistent'
                  ? 'Contradiction'
                  : 'Parametric RREF';

              return (
                <tr
                  key={road.id}
                  className={isSelected ? 'selected-row' : ''}
                  onClick={() => onSelectRoad(road.id)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectRoad(road.id);
                    }
                  }}
                >
                  <td className="mono" style={{ fontWeight: 600 }}>{road.id}</td>
                  <td className="mono">{road.from} → {road.to}</td>
                  <td>{info?.provenance || '—'}</td>
                  <td>{info?.algebraicStatus || '—'}</td>
                  <td>{info?.displayStatus || '—'}</td>
                  <td
                    style={{
                      color:
                        info && info.physicalValidity !== 'valid'
                          ? 'var(--conflict-red)'
                          : 'var(--emerald)',
                      fontWeight: 600,
                    }}
                  >
                    {info?.physicalValidity || '—'}
                  </td>
                  <td className="mono" style={{ fontWeight: 600 }}>{flowText}</td>
                  <td style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{methodText}</td>
                  <td className="mono">{road.capacity ?? '—'}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 24 }}>
                  No roads match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
