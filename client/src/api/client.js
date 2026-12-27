const API_BASE = import.meta.env.VITE_API_URL || '';

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function apiFetch(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message = data?.error || `Request failed (${res.status})`;
    throw new ApiError(res.status, message, data);
  }

  return data;
}

export const api = {
  signup: (payload) => apiFetch('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => apiFetch('/api/auth/login', { method: 'POST', body: payload }),
  me: (token) => apiFetch('/api/auth/me', { token }),

  listMatches: () => apiFetch('/api/matches'),
  getMatch: (matchId) => apiFetch(`/api/matches/${encodeURIComponent(matchId)}`),
  getBalls: (matchId, since = 0) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`),

  getLeaderboard: (matchId) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
  getMyPredictions: (matchId, token) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/predictions`, { token }),
  submitPrediction: (matchId, payload, token) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: payload,
      token,
    }),

  getChat: (matchId) => apiFetch(`/api/matches/${encodeURIComponent(matchId)}/chat`),
  sendChat: (matchId, text, token) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: { text },
      token,
    }),

  askMatch: (matchId, question) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
    }),

  simulateBall: (matchId, payload, token) =>
    apiFetch(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
      method: 'POST',
      body: payload || {},
      token,
    }),

  getAdminOverview: (token) => apiFetch('/api/admin/overview', { token }),
  pauseSimulator: (token) =>
    apiFetch('/api/admin/simulator/pause', { method: 'POST', token }),
  resumeSimulator: (token) =>
    apiFetch('/api/admin/simulator/resume', { method: 'POST', token }),
  createAdminMatch: (payload, token) =>
    apiFetch('/api/admin/matches', { method: 'POST', body: payload, token }),
};
