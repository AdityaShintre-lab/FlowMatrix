import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Keyboard,
  Network,
  Table2,
} from 'lucide-react';

export default function LeftNavRail({
  collapsed,
  onToggleCollapse,
  activeView,
  onChangeView,
  scenarios,
  activeScenarioId,
  onSelectScenario,
  onOpenShortcuts,
}) {
  return (
    <aside
      className={`left-rail ${collapsed ? 'collapsed' : ''}`}
      aria-label="Primary navigation"
    >
      <div>
        <div className="rail-brand">
          <div className="brand-lockup">
            <div className="brand-mark" aria-hidden="true">
              <Network size={16} />
            </div>
            {!collapsed && (
              <div>
                <div className="brand-title">FlowMatrix</div>
                <div className="brand-subtitle">Network Solver</div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="rail-collapse-btn"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>

        <div className="rail-section">
          {!collapsed && <div className="rail-section-label">Workspace</div>}
          <button
            type="button"
            className={`rail-item ${activeView === 'workbench' ? 'active' : ''}`}
            onClick={() => onChangeView('workbench')}
            title="Network Workbench"
          >
            <Network size={16} />
            {!collapsed && <span>Network Workbench</span>}
          </button>
          <button
            type="button"
            className={`rail-item ${activeView === 'table' ? 'active' : ''}`}
            onClick={() => onChangeView('table')}
            title="Results Table"
          >
            <Table2 size={16} />
            {!collapsed && <span>Results Table</span>}
          </button>
        </div>

        <div className="rail-section">
          {!collapsed && <div className="rail-section-label">Sample Scenarios</div>}
          {scenarios.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className={`rail-item ${activeScenarioId === scenario.id ? 'active' : ''}`}
              onClick={() => onSelectScenario(scenario.id)}
              title={`${scenario.name} — ${scenario.subtitle}`}
            >
              <GitBranch size={15} />
              {!collapsed && (
                <div className="rail-scenario-meta">
                  <span>{scenario.name}</span>
                  <span className="rail-scenario-sub">{scenario.subtitle}</span>
                </div>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="rail-footer">
        <button
          type="button"
          className="rail-item"
          onClick={onOpenShortcuts}
          title="Keyboard Shortcuts (?)"
        >
          <Keyboard size={16} />
          {!collapsed && <span>Keyboard Shortcuts</span>}
        </button>
      </div>
    </aside>
  );
}
