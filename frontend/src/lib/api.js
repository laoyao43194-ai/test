const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

export const api = {
  getUsers: () => request('/users'),
  getBids: () => request('/bids'),
  getDeliveries: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/deliveries${qs ? '?' + qs : ''}`);
  },
  getDelivery: (id) => request(`/deliveries/${id}`),
  createDelivery: (body) => request('/deliveries', { method: 'POST', body }),
  updateLandingStatus: (id, landing_status) =>
    request(`/deliveries/${id}/status`, { method: 'PATCH', body: { landing_status } }),
  updateLocation: (id, lat, lng) =>
    request(`/deliveries/${id}/location`, { method: 'PATCH', body: { lat, lng } }),
  getQR: (id) => request(`/deliveries/${id}/qr`),
  getLocationHistory: (id) => request(`/deliveries/${id}/location-history`),
  handover: (id, body) => request(`/deliveries/${id}/handover`, { method: 'POST', body }),
};
