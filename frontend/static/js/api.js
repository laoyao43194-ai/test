// ── API client ──────────────────────────────────────────────────────────────
const BASE = "";   // Same origin; FastAPI serves /api/* and static files

async function apiFetch(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}

const api = {
  // Users
  getUsers:  (role) => apiFetch(`/users/${role ? `?role=${role}` : ""}`),
  getUser:   (id)   => apiFetch(`/users/${id}`),
  createUser:(body) => apiFetch("/users/", { method: "POST", body: JSON.stringify(body) }),

  // Orders
  getOrders: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return apiFetch(`/orders/${q ? `?${q}` : ""}`);
  },
  getOrder:      (id)    => apiFetch(`/orders/${id}`),
  createOrder:   (body)  => apiFetch("/orders/", { method: "POST", body: JSON.stringify(body) }),
  updateOrderStatus: (id, body) => apiFetch(`/orders/${id}/status`, { method: "PATCH", body: JSON.stringify(body) }),

  // Bids
  getBidsForOrder: (orderId) => apiFetch(`/bids/order/${orderId}`),
  placeBid:   (body) => apiFetch("/bids/", { method: "POST", body: JSON.stringify(body) }),
  acceptBid:  (bidId) => apiFetch("/bids/accept", { method: "POST", body: JSON.stringify({ bid_id: bidId }) }),
  withdrawBid:(bidId) => apiFetch(`/bids/${bidId}`, { method: "DELETE" }),

  // Reputation
  getReputation:      (userId)  => apiFetch(`/reputation/user/${userId}`),
  getLeaderboardRed:  (limit)   => apiFetch(`/reputation/leaderboard/red?limit=${limit || 20}`),
  getLeaderboardBlack:(limit)   => apiFetch(`/reputation/leaderboard/black?limit=${limit || 20}`),
  getLeaderboardAll:  (limit)   => apiFetch(`/reputation/leaderboard/all?limit=${limit || 50}`),
  postReview: (body)  => apiFetch("/reputation/reviews", { method: "POST", body: JSON.stringify(body) }),
};

// ── Toast notifications ──────────────────────────────────────────────────────
function showToast(msg, type = "info", duration = 3500) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const t = document.createElement("div");
  t.className = `toast ${type}`;
  t.textContent = msg;
  container.appendChild(t);
  setTimeout(() => t.remove(), duration);
}

// ── Modal helpers ─────────────────────────────────────────────────────────────
function openModal(id) {
  document.getElementById(id)?.classList.add("open");
}
function closeModal(id) {
  document.getElementById(id)?.classList.remove("open");
}
document.addEventListener("click", (e) => {
  if (e.target.classList.contains("modal-overlay")) {
    e.target.classList.remove("open");
  }
  if (e.target.classList.contains("modal-close")) {
    e.target.closest(".modal-overlay")?.classList.remove("open");
  }
});

// ── Tiny state store ──────────────────────────────────────────────────────────
const store = {
  currentUser: null,
  users: [],
  orders: [],
};
