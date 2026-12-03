const DEFAULT_API_BASE = 'http://127.0.0.1:5000/api';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE
).replace(/\/+$/, '');

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (data && data.error) || `Request failed (${response.status})`;
    throw new Error(message);
  }
  return data;
}

export function fetchHealth() {
  return requestJson('/health');
}

export function fetchScenarios() {
  return requestJson('/scenarios');
}

export function fetchScenarioById(scenarioId) {
  return requestJson(`/scenarios/${encodeURIComponent(scenarioId)}`);
}

export function analyzeNetwork(networkPayload, signal) {
  return requestJson('/analyze', {
    method: 'POST',
    body: JSON.stringify(networkPayload),
    signal,
  });
}
