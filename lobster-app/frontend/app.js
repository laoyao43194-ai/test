/**
 * Halifax Lobster Marketplace – Frontend SPA
 *
 * Three payment features:
 *  1. Dead-Loss Adjustment  – buyer uploads dead-lobster photos, deducts weight
 *  2. Quality Bonus         – buyer voluntarily tips per-lb for exceptional catch
 *  3. Stripe Escrow         – buyer pays into escrow; fisherman releases on delivery
 */

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const API = '';          // same origin (FastAPI serves the SPA)
const STRIPE_PK = window._STRIPE_PK || '';   // injected by server or set manually

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let currentUser = null;
let authToken = null;
let currentOrderId = null;   // order open in detail view
let stripe = null;           // Stripe.js instance
let cardElement = null;

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  const saved = localStorage.getItem('lobster_token');
  const savedUser = localStorage.getItem('lobster_user');
  if (saved && savedUser) {
    authToken = saved;
    currentUser = JSON.parse(savedUser);
    applyLoggedInState();
    showView('dashboard');
    loadDashboard();
  } else {
    showView('landing');
  }

  if (STRIPE_PK) {
    stripe = Stripe(STRIPE_PK);
  }

  // Bonus per-lb live preview
  document.getElementById('bonusPerLb').addEventListener('input', updateBonusPreview);
});

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById(`view${name.charAt(0).toUpperCase() + name.slice(1)}`);
  if (el) el.classList.add('active');
}

function applyLoggedInState() {
  document.getElementById('navActions').classList.add('hidden');
  document.getElementById('navUser').classList.remove('hidden');
  document.getElementById('navUserName').textContent = currentUser.name;
  const roleBadge = document.getElementById('navUserRole');
  roleBadge.textContent = currentUser.role === 'fisherman' ? '🎣 Fisherman' : '🏪 Buyer';
  roleBadge.className = `badge badge--${currentUser.role}`;
}

function logout() {
  localStorage.removeItem('lobster_token');
  localStorage.removeItem('lobster_user');
  authToken = null;
  currentUser = null;
  document.getElementById('navActions').classList.remove('hidden');
  document.getElementById('navUser').classList.add('hidden');
  showView('landing');
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------
async function api(method, path, body, isFormData = false) {
  const headers = {};
  if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
  if (!isFormData) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: isFormData ? body : (body ? JSON.stringify(body) : undefined),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || `HTTP ${res.status}`);
  return data;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
async function handleLogin(e) {
  e.preventDefault();
  const errEl = document.getElementById('loginError');
  errEl.classList.add('hidden');
  try {
    const data = await api('POST', '/auth/login', {
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value,
    });
    authToken = data.access_token;
    currentUser = data.user;
    localStorage.setItem('lobster_token', authToken);
    localStorage.setItem('lobster_user', JSON.stringify(currentUser));
    applyLoggedInState();
    showView('dashboard');
    loadDashboard();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const errEl = document.getElementById('registerError');
  errEl.classList.add('hidden');
  try {
    const data = await api('POST', '/auth/register', {
      name: document.getElementById('regName').value,
      email: document.getElementById('regEmail').value,
      password: document.getElementById('regPassword').value,
      role: document.getElementById('regRole').value,
    });
    authToken = data.access_token;
    currentUser = data.user;
    localStorage.setItem('lobster_token', authToken);
    localStorage.setItem('lobster_user', JSON.stringify(currentUser));
    applyLoggedInState();
    showView('dashboard');
    loadDashboard();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
async function loadDashboard() {
  const titleEl = document.getElementById('dashTitle');
  const subEl = document.getElementById('dashSub');
  const btn = document.getElementById('dashActionBtn');

  if (currentUser.role === 'fisherman') {
    titleEl.textContent = 'My Orders';
    subEl.textContent = 'Create orders for your buyers and track escrow status.';
    btn.textContent = '+ New Order';
    btn.onclick = () => toggleCreateOrder(true);
    await loadBuyersForSelect();
  } else {
    titleEl.textContent = 'Incoming Orders';
    subEl.textContent = 'Review orders, submit adjustments, and fund escrow.';
    btn.textContent = '↻ Refresh';
    btn.onclick = loadDashboard;
  }

  try {
    const orders = await api('GET', '/orders');
    renderOrdersList(orders);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderOrdersList(orders) {
  const grid = document.getElementById('ordersList');
  if (!orders.length) {
    grid.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-state__icon">🦞</div>
        <h3>No orders yet</h3>
        <p>${currentUser.role === 'fisherman' ? 'Create your first order above.' : 'Waiting for fishermen to create orders.'}</p>
      </div>`;
    return;
  }
  grid.innerHTML = orders.map(orderCard).join('');
}

function orderCard(o) {
  const statusBadge = `<span class="badge badge--${o.status}">${formatStatus(o.status)}</span>`;
  const dlTag = o.dead_weight_lbs > 0
    ? `<span class="adjustment-tag adjustment-tag--deduction">-${o.dead_weight_lbs} lbs dead</span>`
    : '';
  const bonusTag = o.bonus_per_lb > 0
    ? `<span class="adjustment-tag adjustment-tag--bonus">+$${o.bonus_per_lb}/lb bonus</span>`
    : '';
  const escrowTag = o.stripe_payment_intent_id
    ? `<span class="adjustment-tag" style="color:var(--clr-info);border-color:var(--clr-info);background:#0a1a2d">🔒 Escrow</span>`
    : '';

  return `
    <div class="order-card" onclick="openOrderDetail('${o.id}')">
      <div class="order-card__header">
        <div>
          <div class="order-card__id">#${o.id.slice(0, 8)}</div>
          <div class="order-card__grade">${o.grade.toUpperCase()}</div>
        </div>
        ${statusBadge}
      </div>
      <div class="order-card__amounts">
        <div class="order-card__total">CA$${o.total_amount.toFixed(2)}</div>
        <div class="order-card__breakdown">${o.billable_weight_lbs} lbs × $${o.price_per_lb}/lb</div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.5rem">${dlTag}${bonusTag}${escrowTag}</div>
      <div class="order-card__footer">
        <span>${formatDate(o.created_at)}</span>
        <span>Base: CA$${o.base_amount.toFixed(2)}</span>
      </div>
    </div>`;
}

function formatStatus(s) {
  const map = {
    pending: '⏳ Pending',
    escrow_held: '🔒 Escrow Held',
    adjustments_submitted: '✏️ Adjustments',
    completed: '✅ Completed',
    cancelled: '❌ Cancelled',
    disputed: '⚠️ Disputed',
  };
  return map[s] || s;
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ---------------------------------------------------------------------------
// Create Order (Fisherman)
// ---------------------------------------------------------------------------
async function loadBuyersForSelect() {
  try {
    const buyers = await api('GET', '/users/buyers');
    const sel = document.getElementById('orderBuyerId');
    sel.innerHTML = buyers.map(b => `<option value="${b.id}">${b.name} (${b.email})</option>`).join('');
  } catch (_) {}
}

function toggleCreateOrder(show) {
  const card = document.getElementById('createOrderCard');
  card.classList.toggle('hidden', !show);
  if (show) card.scrollIntoView({ behavior: 'smooth' });
}

async function handleCreateOrder(e) {
  e.preventDefault();
  const errEl = document.getElementById('createOrderError');
  errEl.classList.add('hidden');
  try {
    await api('POST', '/orders', {
      buyer_id: document.getElementById('orderBuyerId').value,
      grade: document.getElementById('orderGrade').value,
      weight_lbs: parseFloat(document.getElementById('orderWeight').value),
      price_per_lb: parseFloat(document.getElementById('orderPrice').value),
      notes: document.getElementById('orderNotes').value || null,
    });
    toggleCreateOrder(false);
    document.getElementById('createOrderForm').reset();
    showToast('Order created!', 'success');
    loadDashboard();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

// ---------------------------------------------------------------------------
// Order Detail
// ---------------------------------------------------------------------------
async function openOrderDetail(orderId) {
  currentOrderId = orderId;
  showView('orderDetail');
  try {
    const o = await api('GET', `/orders/${orderId}`);
    renderOrderDetail(o);
  } catch (err) {
    showToast(err.message, 'error');
    showView('dashboard');
  }
}

function renderOrderDetail(o) {
  const isBuyer = currentUser.id === o.buyer_id;
  const isFisherman = currentUser.id === o.fisherman_id;

  // Escrow steps
  const steps = [
    { label: 'Order Created', desc: 'Fisherman and buyer agree on price', done: true },
    { label: 'Escrow Funded', desc: 'Buyer pays into escrow (funds held by Stripe)', done: ['escrow_held','adjustments_submitted','completed'].includes(o.status) },
    { label: 'Adjustments', desc: 'Dead-loss & quality bonus applied', done: ['adjustments_submitted','completed'].includes(o.status) },
    { label: 'Delivery Confirmed', desc: 'Fisherman releases funds on handover', done: o.status === 'completed' },
  ];

  const stepsHtml = steps.map((s, i) => {
    const isActive = !s.done && (i === 0 || steps[i-1].done);
    return `
      <div class="escrow-step ${s.done ? 'done' : ''} ${isActive ? 'active' : ''}">
        <div class="escrow-step__dot">${s.done ? '✓' : i+1}</div>
        <div class="escrow-step__text">
          <div class="escrow-step__title">${s.label}</div>
          <div class="escrow-step__desc">${s.desc}</div>
        </div>
      </div>`;
  }).join('');

  // Dead-loss section
  const dlSection = o.dead_weight_lbs > 0 ? `
    <div class="detail-row">
      <span class="detail-row__label">Dead Weight</span>
      <span class="detail-row__value" style="color:var(--clr-danger)">-${o.dead_weight_lbs} lbs</span>
    </div>
    <div class="detail-row">
      <span class="detail-row__label">Deduction</span>
      <span class="detail-row__value" style="color:var(--clr-danger)">-CA$${(o.dead_weight_lbs * o.price_per_lb).toFixed(2)}</span>
    </div>
    ${o.dead_loss_photo_urls.length ? `
    <div class="photo-preview" style="margin-top:.5rem">
      ${o.dead_loss_photo_urls.map(url => `<img src="${url}" alt="Dead lobster photo" />`).join('')}
    </div>` : ''}
  ` : '<p class="text-muted" style="font-size:.875rem">No dead-loss reported.</p>';

  // Bonus section
  const bonusSection = o.bonus_per_lb > 0 ? `
    <div class="detail-row">
      <span class="detail-row__label">Bonus per lb</span>
      <span class="detail-row__value" style="color:var(--clr-success)">+CA$${o.bonus_per_lb}/lb</span>
    </div>
    <div class="detail-row">
      <span class="detail-row__label">Total Bonus</span>
      <span class="detail-row__value" style="color:var(--clr-success)">+CA$${o.bonus_amount.toFixed(2)}</span>
    </div>
  ` : '<p class="text-muted" style="font-size:.875rem">No quality bonus added.</p>';

  // Action buttons
  const canFundEscrow = isBuyer && o.status === 'pending';
  const canDeadLoss = isBuyer && ['pending','escrow_held'].includes(o.status);
  const canBonus = isBuyer && ['pending','escrow_held','adjustments_submitted'].includes(o.status);
  const canRelease = isFisherman && ['escrow_held','adjustments_submitted'].includes(o.status);

  const actions = [
    canFundEscrow  ? `<button class="btn btn--primary" onclick="openEscrowModal('${o.id}', ${o.total_amount})">🔒 Fund Escrow</button>` : '',
    canDeadLoss    ? `<button class="btn btn--danger" onclick="openDeadLossModal('${o.id}')">📸 Dead-Loss Adjustment</button>` : '',
    canBonus       ? `<button class="btn btn--success" onclick="openBonusModal('${o.id}', ${o.billable_weight_lbs}, ${o.price_per_lb})">⭐ Quality Bonus</button>` : '',
    canRelease     ? `<button class="btn btn--primary" onclick="handleReleaseEscrow('${o.id}')">✅ Release Escrow (Confirm Delivery)</button>` : '',
  ].filter(Boolean).join('');

  document.getElementById('orderDetailContent').innerHTML = `
    <div class="order-detail__card">
      <!-- Header -->
      <div class="order-detail__section" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem">
        <div>
          <h2 style="margin-bottom:.25rem">Order <code>#${o.id.slice(0,8)}</code></h2>
          <span class="badge badge--${o.status}">${formatStatus(o.status)}</span>
          <span class="badge badge--${o.grade}" style="margin-left:.5rem;background:var(--clr-surface-2);color:var(--clr-warning)">${o.grade.toUpperCase()}</span>
        </div>
        <div style="text-align:right">
          <div style="font-size:2rem;font-weight:800;color:var(--clr-primary)">CA$${o.total_amount.toFixed(2)}</div>
          <div class="text-muted" style="font-size:.8rem">Total payable</div>
        </div>
      </div>

      <!-- Escrow Timeline -->
      <div class="order-detail__section">
        <h3>Escrow Flow</h3>
        <div class="escrow-timeline">${stepsHtml}</div>
      </div>

      <!-- Financials -->
      <div class="order-detail__section">
        <h3>Financials</h3>
        <div class="detail-row">
          <span class="detail-row__label">Grade</span>
          <span class="detail-row__value">${o.grade.toUpperCase()}</span>
        </div>
        <div class="detail-row">
          <span class="detail-row__label">Original Weight</span>
          <span class="detail-row__value">${o.weight_lbs} lbs</span>
        </div>
        <div class="detail-row">
          <span class="detail-row__label">Billable Weight</span>
          <span class="detail-row__value">${o.billable_weight_lbs} lbs</span>
        </div>
        <div class="detail-row">
          <span class="detail-row__label">Price per lb</span>
          <span class="detail-row__value">CA$${o.price_per_lb}</span>
        </div>
        <div class="detail-row">
          <span class="detail-row__label">Base Amount</span>
          <span class="detail-row__value">CA$${o.base_amount.toFixed(2)}</span>
        </div>
        ${o.bonus_amount > 0 ? `
        <div class="detail-row">
          <span class="detail-row__label">Quality Bonus</span>
          <span class="detail-row__value" style="color:var(--clr-success)">+CA$${o.bonus_amount.toFixed(2)}</span>
        </div>` : ''}
        <div class="detail-row" style="border-top:1px solid var(--clr-border);padding-top:.5rem;margin-top:.5rem">
          <span class="detail-row__label" style="font-weight:700">Total</span>
          <span class="detail-row__value detail-row__value--large">CA$${o.total_amount.toFixed(2)}</span>
        </div>
      </div>

      <!-- Dead-Loss Adjustment -->
      <div class="order-detail__section">
        <h3>📸 Dead-Loss Adjustment (Culls)</h3>
        ${dlSection}
      </div>

      <!-- Quality Bonus -->
      <div class="order-detail__section">
        <h3>⭐ Quality Bonus (Grades)</h3>
        ${bonusSection}
      </div>

      <!-- Escrow Status -->
      <div class="order-detail__section">
        <h3>🔒 Escrow Status</h3>
        ${o.stripe_payment_intent_id
          ? `<div class="detail-row"><span class="detail-row__label">PaymentIntent</span><span class="detail-row__value"><code>${o.stripe_payment_intent_id}</code></span></div>`
          : '<p class="text-muted" style="font-size:.875rem">No escrow funded yet.</p>'}
        ${o.stripe_transfer_id
          ? `<div class="detail-row"><span class="detail-row__label">Transfer</span><span class="detail-row__value"><code>${o.stripe_transfer_id}</code></span></div>`
          : ''}
      </div>

      <!-- Actions -->
      ${actions ? `<div class="action-group">${actions}</div>` : ''}
    </div>`;
}

// ---------------------------------------------------------------------------
// Feature 1 – Dead-Loss Modal
// ---------------------------------------------------------------------------
function openDeadLossModal(orderId) {
  currentOrderId = orderId;
  document.getElementById('dlWeight').value = '';
  document.getElementById('dlNotes').value = '';
  document.getElementById('dlPhotoPreview').innerHTML = '';
  document.getElementById('dlError').classList.add('hidden');
  document.getElementById('modalDeadLoss').classList.remove('hidden');
}

function previewPhotos(input) {
  const preview = document.getElementById('dlPhotoPreview');
  preview.innerHTML = '';
  Array.from(input.files).forEach(file => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = document.createElement('img');
      img.src = e.target.result;
      preview.appendChild(img);
    };
    reader.readAsDataURL(file);
  });
}

async function handleDeadLoss(e) {
  e.preventDefault();
  const errEl = document.getElementById('dlError');
  errEl.classList.add('hidden');

  const weight = parseFloat(document.getElementById('dlWeight').value);
  const notes = document.getElementById('dlNotes').value;
  const photos = document.getElementById('dlPhotos').files;

  const fd = new FormData();
  fd.append('dead_weight_lbs', weight);
  if (notes) fd.append('notes', notes);
  Array.from(photos).forEach(f => fd.append('photos', f));

  try {
    const result = await api('POST', `/orders/${currentOrderId}/dead-loss`, fd, true);
    closeModal('modalDeadLoss');
    showToast(`Dead-loss applied: -${weight} lbs (-CA$${result.deducted_amount.toFixed(2)})`, 'success');
    openOrderDetail(currentOrderId);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

// ---------------------------------------------------------------------------
// Feature 2 – Quality Bonus Modal
// ---------------------------------------------------------------------------
let _bonusContext = { billableWeight: 0, pricePerLb: 0 };

function openBonusModal(orderId, billableWeight, pricePerLb) {
  currentOrderId = orderId;
  _bonusContext = { billableWeight, pricePerLb };
  document.getElementById('bonusPerLb').value = '';
  document.getElementById('bonusNotes').value = '';
  document.getElementById('bonusPreview').classList.add('hidden');
  document.getElementById('bonusError').classList.add('hidden');
  document.getElementById('modalBonus').classList.remove('hidden');
}

function updateBonusPreview() {
  const perLb = parseFloat(document.getElementById('bonusPerLb').value) || 0;
  const preview = document.getElementById('bonusPreview');
  if (perLb > 0) {
    const total = (perLb * _bonusContext.billableWeight).toFixed(2);
    preview.textContent = `Bonus: CA$${perLb}/lb × ${_bonusContext.billableWeight} lbs = +CA$${total}`;
    preview.classList.remove('hidden');
  } else {
    preview.classList.add('hidden');
  }
}

async function handleBonus(e) {
  e.preventDefault();
  const errEl = document.getElementById('bonusError');
  errEl.classList.add('hidden');

  const bonusPerLb = parseFloat(document.getElementById('bonusPerLb').value);
  const notes = document.getElementById('bonusNotes').value;

  try {
    const result = await api('POST', `/orders/${currentOrderId}/quality-bonus`, {
      bonus_per_lb: bonusPerLb,
      notes: notes || null,
    });
    closeModal('modalBonus');
    showToast(`Quality bonus applied: +CA$${result.bonus_amount.toFixed(2)}`, 'success');
    openOrderDetail(currentOrderId);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
}

// ---------------------------------------------------------------------------
// Feature 3 – Stripe Escrow
// ---------------------------------------------------------------------------
let _escrowPaymentIntentId = null;

function openEscrowModal(orderId, totalAmount) {
  currentOrderId = orderId;
  _escrowPaymentIntentId = null;
  document.getElementById('escrowAmountDisplay').innerHTML = `
    CA$${totalAmount.toFixed(2)}
    <small>Will be held in escrow until delivery is confirmed</small>`;
  document.getElementById('escrowError').classList.add('hidden');
  document.getElementById('escrowConfirmBtn').disabled = false;

  // Clear old Stripe element
  document.getElementById('escrowStripeElement').innerHTML = `
    <div class="mock-payment-notice">
      <div class="mock-badge">🧪 Demo / Test Mode</div>
      <p>No real Stripe key is configured. In production this shows Stripe's card form.</p>
      <p>Click <strong>Confirm Escrow</strong> to simulate a successful hold.</p>
    </div>`;

  document.getElementById('modalEscrow').classList.remove('hidden');
}

async function handleEscrowConfirm() {
  const btn = document.getElementById('escrowConfirmBtn');
  const errEl = document.getElementById('escrowError');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Processing…';
  errEl.classList.add('hidden');

  try {
    // Step 1: Create PaymentIntent (escrow hold)
    const result = await api('POST', `/orders/${currentOrderId}/escrow/create`);
    _escrowPaymentIntentId = result.payment_intent_id;

    if (stripe && !result.mock_mode) {
      // Real Stripe flow: mount card element and confirm
      const elements = stripe.elements();
      cardElement = elements.create('card', { style: { base: { color: '#e6edf3', fontSize: '16px' } } });
      document.getElementById('escrowStripeElement').innerHTML = '<div id="stripeCard"></div>';
      cardElement.mount('#stripeCard');

      const { error, paymentIntent } = await stripe.confirmCardPayment(result.client_secret, {
        payment_method: { card: cardElement },
      });

      if (error) throw new Error(error.message);
      if (paymentIntent.status !== 'requires_capture') throw new Error('Payment not authorised');
    }
    // In mock mode we skip card collection — the PaymentIntent is already "held"

    closeModal('modalEscrow');
    showToast('Escrow funded! Funds are held securely.', 'success');
    openOrderDetail(currentOrderId);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = '🔒 Confirm Escrow';
  }
}

async function handleReleaseEscrow(orderId) {
  if (!confirm('Release escrow and transfer funds to the fisherman?')) return;
  try {
    const result = await api('POST', `/orders/${orderId}/escrow/release`);
    showToast(`Funds released! CA$${result.amount_transferred_cad?.toFixed(2) || '–'} transferred to fisherman.`, 'success');
    openOrderDetail(orderId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ---------------------------------------------------------------------------
// Modal helpers
// ---------------------------------------------------------------------------
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// Close modals on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal:not(.hidden)').forEach(m => m.classList.add('hidden'));
  }
});

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
let _toastTimer;
function showToast(msg, type = 'info') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = `toast toast--${type}`;
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.add('hidden'), 4000);
}
