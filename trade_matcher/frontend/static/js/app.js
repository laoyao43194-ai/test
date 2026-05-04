/**
 * Trade Matcher — Frontend SPA
 * Handles all API calls, UI rendering, modals, timers, star ratings.
 */

const API = "/api";

/* ─── State ──────────────────────────────────────────────────────────────── */
let _auctions = [];
let _users    = [];
let _trades   = [];
let _bidTarget = null;     // {auction, floor}
let _ratingTarget = null;  // {trade}
let _ratingVals = { quality_accuracy: 0, payment_speed: 0 };
let _countdownTimers = [];

/* ─── Navigation ─────────────────────────────────────────────────────────── */
document.querySelectorAll(".nav-link").forEach(link => {
  link.addEventListener("click", e => {
    e.preventDefault();
    const sec = link.dataset.section;
    navigate(sec);
  });
});

function navigate(sec) {
  document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
  document.querySelectorAll(".nav-link").forEach(l => l.classList.remove("active"));
  document.getElementById(`section-${sec}`)?.classList.add("active");
  document.querySelector(`[data-section="${sec}"]`)?.classList.add("active");

  switch (sec) {
    case "auctions":      App.loadAuctions(); break;
    case "create-auction":App.prepareAuctionForm(); break;
    case "trades":        App.loadTrades(); break;
    case "users":         App.loadUsers(); break;
  }
}

/* ─── Fetch helpers ──────────────────────────────────────────────────────── */
async function api(method, path, body) {
  const opts = { method, headers: { "Content-Type": "application/json" } };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(API + path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}
const GET    = path        => api("GET",    path);
const POST   = (path, b)   => api("POST",   path, b);

/* ─── Toast ──────────────────────────────────────────────────────────────── */
let _toastTimer;
function toast(msg, type = "info") {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.className = `toast ${type}`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.add("hidden"), 4000);
}

/* ─── Star Rating Widget ──────────────────────────────────────────────────── */
function initStars() {
  document.querySelectorAll(".star-row").forEach(row => {
    const field = row.dataset.field;
    const stars = row.querySelectorAll(".star");

    stars.forEach(star => {
      star.addEventListener("mouseenter", () => highlightStars(stars, +star.dataset.val));
      star.addEventListener("mouseleave", () => highlightStars(stars, _ratingVals[field]));
      star.addEventListener("click", () => {
        _ratingVals[field] = +star.dataset.val;
        highlightStars(stars, _ratingVals[field]);
      });
    });
  });
}

function highlightStars(stars, val) {
  stars.forEach(s => {
    s.classList.toggle("active", +s.dataset.val <= val);
  });
}

/* ─── Countdown timers ───────────────────────────────────────────────────── */
function startCountdowns() {
  _countdownTimers.forEach(clearInterval);
  _countdownTimers = [];

  document.querySelectorAll("[data-ends-at]").forEach(el => {
    const update = () => {
      const diff = new Date(el.dataset.endsAt) - Date.now();
      if (diff <= 0) {
        el.textContent = "⏰ Ended";
        el.classList.remove("safe");
        return;
      }
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      el.textContent = h > 0
        ? `${h}h ${m}m ${s}s`
        : m > 0 ? `${m}m ${s}s` : `${s}s`;
      el.classList.toggle("safe", diff > 300000);   // green if >5 min
    };
    update();
    _countdownTimers.push(setInterval(update, 1000));
  });
}

/* ─── Hero stats ─────────────────────────────────────────────────────────── */
async function loadStats() {
  try {
    const [auctions, trades, users] = await Promise.all([
      GET("/auctions?status=active"),
      GET("/trades"),
      GET("/users"),
    ]);
    document.getElementById("statAuctions").textContent = auctions.length;
    document.getElementById("statTrades").textContent   = trades.length;
    document.getElementById("statUsers").textContent    = users.length;
  } catch {}
}

/* ─── Users ──────────────────────────────────────────────────────────────── */
async function loadUsers() {
  const grid = document.getElementById("userList");
  grid.innerHTML = '<div class="loading-msg">Loading…</div>';
  try {
    _users = await GET("/users");
    if (!_users.length) {
      grid.innerHTML = '<div class="empty-msg">No users yet. Register some!</div>';
      return;
    }
    grid.innerHTML = _users.map(renderUserCard).join("");
  } catch (e) {
    grid.innerHTML = `<div class="empty-msg error">Error: ${e.message}</div>`;
  }
}

function renderUserCard(u) {
  const roleClass = `role-${u.role}`;
  const stars = n => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
  return `
  <div class="card user-card">
    <div class="card-header">
      <div>
        <div class="card-title">${esc(u.full_name)}</div>
        <div class="card-subtitle">@${esc(u.username)} · ${esc(u.email)}</div>
      </div>
      <span class="user-role-badge ${roleClass}">${u.role}</span>
    </div>
    <div class="rating-bar">
      <span class="label">Quality Accuracy</span>
      <span class="stars-display">${stars(u.avg_quality_rating)}</span>
      <span class="rating-val">${u.avg_quality_rating.toFixed(1)}</span>
    </div>
    <div class="rating-bar">
      <span class="label">Payment Speed</span>
      <span class="stars-display">${stars(u.avg_payment_rating)}</span>
      <span class="rating-val">${u.avg_payment_rating.toFixed(1)}</span>
    </div>
    <div style="font-size:.8rem;color:var(--text-muted)">${u.total_ratings} rating(s)</div>
  </div>`;
}

/* ─── Auctions ───────────────────────────────────────────────────────────── */
async function loadAuctions() {
  const grid = document.getElementById("auctionGrid");
  grid.innerHTML = '<div class="loading-msg">Loading auctions…</div>';
  try {
    _auctions = await GET("/auctions");
    _users    = _users.length ? _users : await GET("/users");
    if (!_auctions.length) {
      grid.innerHTML = '<div class="empty-msg">No auctions listed yet.</div>';
      return;
    }
    grid.innerHTML = _auctions.map(renderAuctionCard).join("");
    startCountdowns();
  } catch (e) {
    grid.innerHTML = `<div class="empty-msg">Error: ${e.message}</div>`;
  }
}

function renderAuctionCard(a) {
  const fisherman = _users.find(u => u.id === a.fisherman_id);
  const topBid    = a.bids && a.bids[0];
  const badgeClass = `badge-${a.status}`;
  const statusLabel = {
    active: "🟢 Active", closed: "🔒 Matched",
    delivered: "✅ Delivered", cancelled: "❌ Cancelled"
  }[a.status] || a.status;

  return `
  <div class="card">
    <div class="card-header">
      <div>
        <div class="card-title">${esc(a.fish_species)}</div>
        <div class="card-subtitle">by ${fisherman ? esc(fisherman.full_name) : `User #${a.fisherman_id}`}</div>
      </div>
      <span class="badge ${badgeClass}">${statusLabel}</span>
    </div>

    ${a.location ? `<div style="font-size:.8rem;color:var(--text-muted)">📍 ${esc(a.location)}</div>` : ""}
    ${a.description ? `<div style="font-size:.85rem">${esc(a.description)}</div>` : ""}

    <dl class="card-detail">
      <dt>Weight</dt>  <dd>${a.estimated_weight_kg} kg</dd>
      <dt>Start price</dt><dd>$${a.starting_price.toFixed(2)}/kg</dd>
      <dt>Min increment</dt><dd>$${a.min_increment.toFixed(2)}</dd>
      <dt>Bids</dt>    <dd>${a.bids ? a.bids.length : 0}</dd>
    </dl>

    ${topBid ? `
    <div class="top-bid">
      🏆 Top bid: <strong>$${topBid.amount.toFixed(2)}/kg</strong>
      (est. total $${topBid.total_estimated.toFixed(2)})
    </div>` : `<div class="top-bid" style="background:#fff7ed">No bids yet</div>`}

    ${a.status === "active" ? `
    <div class="countdown ${new Date(a.ends_at) - Date.now() > 300000 ? "safe" : ""}"
         data-ends-at="${a.ends_at}">…</div>` : ""}

    <div class="card-actions">
      ${a.status === "active"
        ? `<button class="btn btn-primary btn-sm" onclick="App.openBidModal(${a.id})">🔨 Bid</button>`
        : ""}
      ${a.status !== "active" && a.status !== "cancelled" && a.bids && a.bids.length
        ? `<button class="btn btn-secondary btn-sm" onclick="App.viewTradeForAuction(${a.id})">📋 View Trade</button>`
        : ""}
    </div>
  </div>`;
}

/* ─── Create Auction Form ────────────────────────────────────────────────── */
async function prepareAuctionForm() {
  _users = _users.length ? _users : await GET("/users");
  const sel = document.getElementById("auctFisherman");
  const fishermen = _users.filter(u => u.role === "fisherman");
  sel.innerHTML = fishermen.length
    ? fishermen.map(u => `<option value="${u.id}">${esc(u.full_name)} (@${esc(u.username)})</option>`).join("")
    : '<option disabled>No fishermen registered</option>';

  // Default end time: 2 minutes from now (for demo)
  const d = new Date(Date.now() + 2 * 60 * 1000);
  d.setSeconds(0, 0);
  document.getElementById("auctEnds").value = d.toISOString().slice(0, 16);
}

document.getElementById("auctionForm").addEventListener("submit", async e => {
  e.preventDefault();
  const endsAt = new Date(document.getElementById("auctEnds").value);
  try {
    await POST("/auctions", {
      fisherman_id:       +document.getElementById("auctFisherman").value,
      fish_species:       document.getElementById("auctSpecies").value.trim(),
      estimated_weight_kg:+document.getElementById("auctWeight").value,
      starting_price:     +document.getElementById("auctPrice").value,
      min_increment:      +document.getElementById("auctIncrement").value,
      ends_at:            endsAt.toISOString(),
      location:           document.getElementById("auctLocation").value.trim() || undefined,
      description:        document.getElementById("auctDesc").value.trim() || undefined,
    });
    toast("Auction created! 🎣", "success");
    e.target.reset();
    navigate("auctions");
  } catch (err) {
    toast(`Error: ${err.message}`, "error");
  }
});

/* ─── Bid Modal ──────────────────────────────────────────────────────────── */
async function openBidModal(auctionId) {
  const a = _auctions.find(x => x.id === auctionId);
  if (!a) return;
  const topBid = a.bids && a.bids[0];
  const floor  = topBid ? topBid.amount + a.min_increment : a.starting_price;

  _bidTarget = { auction: a, floor };

  _users = _users.length ? _users : await GET("/users");
  const buyers = _users.filter(u => u.role === "buyer");
  document.getElementById("bidBuyer").innerHTML = buyers.length
    ? buyers.map(u => `<option value="${u.id}">${esc(u.full_name)}</option>`).join("")
    : '<option disabled>No buyers registered</option>';

  document.getElementById("bidModalTitle").textContent = `Bid on ${a.fish_species}`;
  document.getElementById("bidModalInfo").innerHTML = `
    <dl class="card-detail">
      <dt>Weight</dt><dd>${a.estimated_weight_kg} kg</dd>
      <dt>Minimum bid</dt><dd>$${floor.toFixed(2)}/kg</dd>
    </dl>`;
  const amountInput = document.getElementById("bidAmount");
  amountInput.min  = floor;
  amountInput.value = floor.toFixed(2);

  updateBidEstimate();
  document.getElementById("bidModal").classList.remove("hidden");
}

document.getElementById("bidAmount").addEventListener("input", updateBidEstimate);

function updateBidEstimate() {
  if (!_bidTarget) return;
  const amt = +document.getElementById("bidAmount").value || 0;
  const est = amt * _bidTarget.auction.estimated_weight_kg;
  document.getElementById("bidEstimate").textContent =
    amt > 0 ? `Estimated total: $${est.toFixed(2)}` : "";
}

function closeBidModal() {
  document.getElementById("bidModal").classList.add("hidden");
  _bidTarget = null;
}

async function submitBid() {
  if (!_bidTarget) return;
  const amount   = +document.getElementById("bidAmount").value;
  const buyer_id = +document.getElementById("bidBuyer").value;

  if (amount < _bidTarget.floor) {
    toast(`Bid must be at least $${_bidTarget.floor.toFixed(2)}/kg`, "error");
    return;
  }
  try {
    await POST(`/auctions/${_bidTarget.auction.id}/bids`, {
      auction_id: _bidTarget.auction.id,
      buyer_id,
      amount,
    });
    toast("Bid placed! 🔨", "success");
    closeBidModal();
    await loadAuctions();
  } catch (err) {
    toast(`Error: ${err.message}`, "error");
  }
}

/* ─── Trade Matcher ──────────────────────────────────────────────────────── */
async function runMatcher() {
  try {
    const res = await POST("/trades/match");
    if (res.matched_count === 0) {
      toast("No expired auctions to match right now.", "info");
    } else {
      toast(`✅ ${res.matched_count} auction(s) matched! QR receipts generated.`, "success");
    }
    await loadAuctions();
    loadStats();
  } catch (err) {
    toast(`Matcher error: ${err.message}`, "error");
  }
}

/* ─── Trades ──────────────────────────────────────────────────────────────── */
async function loadTrades() {
  const list = document.getElementById("tradeList");
  list.innerHTML = '<div class="loading-msg">Loading trades…</div>';
  try {
    _trades = await GET("/trades");
    _users  = _users.length ? _users : await GET("/users");
    if (!_trades.length) {
      list.innerHTML = '<div class="empty-msg">No matched trades yet. Run the matcher after auctions expire.</div>';
      return;
    }
    list.innerHTML = _trades.map(renderTradeCard).join("");
  } catch (e) {
    list.innerHTML = `<div class="empty-msg">Error: ${e.message}</div>`;
  }
}

function renderTradeCard(t) {
  const fisherman = _users.find(u => u.id === t.fisherman_id);
  const buyer     = _users.find(u => u.id === t.buyer_id);
  const badgeClass = `badge-${t.status}`;
  const statusLabel = { pending: "⏳ Pending Delivery", delivered: "✅ Delivered", disputed: "⚠️ Disputed" }[t.status] || t.status;

  return `
  <div class="card">
    <div class="card-header">
      <div>
        <div class="card-title">Trade #${t.id}</div>
        <div class="card-subtitle">Auction #${t.auction_id}</div>
      </div>
      <span class="badge ${badgeClass}">${statusLabel}</span>
    </div>

    <dl class="card-detail">
      <dt>Fisherman</dt><dd>${fisherman ? esc(fisherman.full_name) : `#${t.fisherman_id}`}</dd>
      <dt>Buyer</dt>    <dd>${buyer     ? esc(buyer.full_name)     : `#${t.buyer_id}`}</dd>
      <dt>Price</dt>    <dd>$${t.price_per_kg.toFixed(2)}/kg</dd>
      <dt>Est. weight</dt><dd>${t.estimated_weight_kg} kg</dd>
      <dt>Est. total</dt> <dd>$${t.estimated_total.toFixed(2)}</dd>
      ${t.actual_weight_kg ? `<dt>Actual weight</dt><dd>${t.actual_weight_kg} kg</dd>` : ""}
      ${t.final_total      ? `<dt>Final total</dt>  <dd>$${t.final_total.toFixed(2)}</dd>` : ""}
      <dt>Matched</dt>  <dd>${fmtDate(t.matched_at)}</dd>
      ${t.delivered_at ? `<dt>Delivered</dt><dd>${fmtDate(t.delivered_at)}</dd>` : ""}
    </dl>

    <div class="card-actions">
      <button class="btn btn-secondary btn-sm" onclick="App.showQR(${t.id})">🔲 QR Receipts</button>
      ${t.status === "delivered"
        ? `<button class="btn btn-gold btn-sm" onclick="App.openRatingModal(${t.id})">⭐ Rate</button>`
        : ""}
    </div>
  </div>`;
}

async function viewTradeForAuction(auctionId) {
  try {
    const trades = await GET("/trades");
    const t = trades.find(x => x.auction_id === auctionId);
    if (!t) { toast("Trade not yet created — run the matcher.", "info"); return; }
    navigate("trades");
  } catch {}
}

/* ─── QR Receipt Modal ───────────────────────────────────────────────────── */
async function showQR(tradeId) {
  const t = _trades.find(x => x.id === tradeId) || await GET(`/trades/${tradeId}`);

  document.getElementById("qrModalTitle").textContent = `Digital Receipts — Trade #${tradeId}`;

  const fToken = t.fisherman_qr_token;
  const bToken = t.buyer_qr_token;

  const fImg = document.getElementById("qrFishermanImg");
  const bImg = document.getElementById("qrBuyerImg");

  fImg.src = `/api/trades/${tradeId}/qr/fisherman?t=${Date.now()}`;
  bImg.src = `/api/trades/${tradeId}/qr/buyer?t=${Date.now()}`;

  document.getElementById("qrFishermanToken").textContent = `Token: ${fToken}`;
  document.getElementById("qrBuyerToken").textContent     = `Token: ${bToken}`;

  document.getElementById("qrFishermanLink").href = `/api/trades/${tradeId}/qr/fisherman`;
  document.getElementById("qrBuyerLink").href     = `/api/trades/${tradeId}/qr/buyer`;

  document.getElementById("qrModal").classList.remove("hidden");
}

function closeQrModal() {
  document.getElementById("qrModal").classList.add("hidden");
}

/* ─── Delivery Confirmation ──────────────────────────────────────────────── */
document.getElementById("deliveryForm").addEventListener("submit", async e => {
  e.preventDefault();
  const token  = document.getElementById("delivToken").value.trim();
  const weight = +document.getElementById("delivWeight").value;
  const result = document.getElementById("deliveryResult");
  result.classList.add("hidden");

  try {
    const trade = await POST("/trades/deliver", { qr_token: token, actual_weight_kg: weight });
    result.classList.remove("hidden");
    result.innerHTML = `
      <h4>✅ Delivery Confirmed!</h4>
      <dl class="card-detail" style="margin-top:.5rem">
        <dt>Trade</dt>      <dd>#${trade.id}</dd>
        <dt>Actual weight</dt><dd>${trade.actual_weight_kg} kg</dd>
        <dt>Final total</dt>  <dd>$${trade.final_total.toFixed(2)}</dd>
      </dl>
      <div style="margin-top:1rem">
        <button class="btn btn-gold btn-sm" onclick="App.openRatingModal(${trade.id})">⭐ Rate this trade</button>
      </div>`;
    toast("Delivery confirmed! 🐟📦", "success");
    loadStats();
  } catch (err) {
    toast(`Error: ${err.message}`, "error");
  }
});

/* ─── Rating Modal ───────────────────────────────────────────────────────── */
async function openRatingModal(tradeId) {
  const t = _trades.find(x => x.id === tradeId) || await GET(`/trades/${tradeId}`);
  _ratingTarget = t;
  _ratingVals = { quality_accuracy: 0, payment_speed: 0 };

  // Reset stars
  document.querySelectorAll(".star").forEach(s => s.classList.remove("active"));

  _users = _users.length ? _users : await GET("/users");
  const fisherman = _users.find(u => u.id === t.fisherman_id);
  const buyer     = _users.find(u => u.id === t.buyer_id);

  document.getElementById("ratingTradeId").value = tradeId;
  document.getElementById("ratingTradeInfo").innerHTML = `
    <p style="font-size:.9rem;color:var(--text-muted);margin-bottom:.5rem">
      Trade #${tradeId}: rate your counterpart after delivery.
    </p>`;

  const sel = document.getElementById("ratingRaterId");
  sel.innerHTML = [fisherman, buyer].filter(Boolean).map(u =>
    `<option value="${u.id}">${esc(u.full_name)} (${u.role})</option>`
  ).join("");

  document.getElementById("ratingModal").classList.remove("hidden");
}

function closeRatingModal() {
  document.getElementById("ratingModal").classList.add("hidden");
  _ratingTarget = null;
}

async function submitRating() {
  if (!_ratingTarget) return;
  const tradeId = +document.getElementById("ratingTradeId").value;
  const raterId = +document.getElementById("ratingRaterId").value;

  if (!_ratingVals.quality_accuracy || !_ratingVals.payment_speed) {
    toast("Please rate both Quality Accuracy and Payment Speed.", "error");
    return;
  }

  // Determine ratee (the other party)
  const t = _ratingTarget;
  const rateeId = raterId === t.fisherman_id ? t.buyer_id : t.fisherman_id;

  try {
    await POST(`/trades/${tradeId}/rate`, {
      trade_id:         tradeId,
      rater_id:         raterId,
      ratee_id:         rateeId,
      quality_accuracy: _ratingVals.quality_accuracy,
      payment_speed:    _ratingVals.payment_speed,
      comment:          document.getElementById("ratingComment").value.trim() || undefined,
    });
    toast("Rating submitted! ⭐", "success");
    closeRatingModal();
    loadUsers();
  } catch (err) {
    toast(`Error: ${err.message}`, "error");
  }
}

/* ─── Utility ─────────────────────────────────────────────────────────────── */
function esc(s) {
  if (!s) return "";
  return String(s)
    .replace(/&/g,"&amp;").replace(/</g,"&lt;")
    .replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString();
}

/* ─── User creation ──────────────────────────────────────────────────────── */
function showCreateUser() {
  document.getElementById("userFormWrap").classList.remove("hidden");
}
function hideCreateUser() {
  document.getElementById("userFormWrap").classList.add("hidden");
}

document.getElementById("userForm").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    await POST("/users", {
      username:  document.getElementById("uUsername").value.trim(),
      full_name: document.getElementById("uFullName").value.trim(),
      role:      document.getElementById("uRole").value,
      email:     document.getElementById("uEmail").value.trim(),
      phone:     document.getElementById("uPhone").value.trim() || undefined,
    });
    toast("User registered! 👋", "success");
    e.target.reset();
    hideCreateUser();
    _users = [];
    await loadUsers();
  } catch (err) {
    toast(`Error: ${err.message}`, "error");
  }
});

/* ─── Public App namespace ───────────────────────────────────────────────── */
const App = {
  loadAuctions,
  loadTrades,
  loadUsers,
  prepareAuctionForm,
  openBidModal,
  closeBidModal,
  submitBid,
  runMatcher,
  viewTradeForAuction,
  showQR,
  closeQrModal,
  openRatingModal,
  closeRatingModal,
  submitRating,
  showCreateUser,
  hideCreateUser,
};

/* ─── Init ───────────────────────────────────────────────────────────────── */
(async () => {
  initStars();
  await loadStats();
  await loadAuctions();
})();
