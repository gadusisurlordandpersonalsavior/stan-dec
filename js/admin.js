// ============================================================================
// STANDEC DRINKING WATER FACTORY - ADMIN DASHBOARD LOGIC (admin.js)
// ============================================================================

import { supabase, formatNaira, formatDate, showToast, escapeHtml } from './supabase-config.js';
import { requireRole, logoutUser } from './auth.js';

const STORAGE_BUCKET = 'factory-media';
const PAYMENT_ACCOUNT = {
  bankName: 'Opay',
  accountName: 'Valentina Dike',
  accountNumber: '9139988136',
  whatsappUrl: 'https://wa.me/2348028602863',
};

const ORDER_STATUSES = ['Pending', 'Processing', 'Out for Delivery', 'Delivered'];
const PAYMENT_STATUSES = ['Unpaid', 'Payment Sent', 'Confirmed'];

let currentAdmin = null;
let activitiesCache = [];
let ordersCache = [];

document.addEventListener('DOMContentLoaded', async () => {
  const auth = await requireRole('admin');
  if (!auth) return;

  currentAdmin = auth.profile;
  const adminNameEl = document.getElementById('admin-sidebar-name');
  if (adminNameEl) {
    adminNameEl.textContent = currentAdmin.contact_name || 'Factory Admin';
  }

  initSidebarNavigation();
  initActivityForm();
  initActivityImageUpload();

  await refreshDashboard();
});

function initSidebarNavigation() {
  const sidebar = document.getElementById('dashboard-sidebar');
  const toggleBtn = document.getElementById('mobile-sidebar-btn');

  let closeBtn = document.getElementById('close-sidebar-btn');
  if (!closeBtn && sidebar) {
    closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.id = 'close-sidebar-btn';
    closeBtn.className = 'sidebar-close-btn';
    closeBtn.setAttribute('aria-label', 'Close menu');
    closeBtn.innerHTML = '&times;';

    const topContainer = sidebar.querySelector('.sidebar-brand')?.parentElement || sidebar.firstElementChild;
    if (topContainer) {
      topContainer.classList.add('sidebar-header-row');
      topContainer.appendChild(closeBtn);
    } else {
      sidebar.prepend(closeBtn);
    }
  }

  let backdrop = document.getElementById('sidebar-backdrop');
  if (!backdrop && sidebar?.parentElement) {
    backdrop = document.createElement('div');
    backdrop.id = 'sidebar-backdrop';
    backdrop.className = 'sidebar-backdrop';
    sidebar.parentElement.insertBefore(backdrop, sidebar.nextSibling);
  }

  const setSidebarOpen = (open) => {
    sidebar?.classList.toggle('open', open);
    backdrop?.classList.toggle('visible', open);
  };

  const syncForViewport = () => {
    if (window.innerWidth > 900) {
      setSidebarOpen(false);
    }
  };

  toggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = sidebar?.classList.contains('open');
    setSidebarOpen(!isOpen);
  });

  closeBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    setSidebarOpen(false);
  });

  backdrop?.addEventListener('click', () => setSidebarOpen(false));

  window.addEventListener('resize', syncForViewport);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setSidebarOpen(false);
  });

  document.querySelectorAll('.sidebar-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-btn[data-tab]').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      const targetPanel = document.getElementById(`tab-${btn.dataset.tab}`);
      targetPanel?.classList.add('active');
      setSidebarOpen(false);
    });
  });

  document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
    await logoutUser();
  });
}

async function refreshDashboard() {
  await Promise.all([
    loadAdminActivities(),
    loadAdminOrders(),
    loadDistributors(),
    loadContactMessages(),
  ]);
  updateKpis();
}

function updateKpis() {
  const totalOrdersEl = document.getElementById('kpi-total-orders');
  const pendingOrdersEl = document.getElementById('kpi-pending-orders');
  const revenueEl = document.getElementById('kpi-revenue');
  const distributorsEl = document.getElementById('kpi-distributors');
  const activitiesEl = document.getElementById('kpi-activities');

  if (totalOrdersEl) totalOrdersEl.textContent = String(ordersCache.length);
  if (pendingOrdersEl) {
    pendingOrdersEl.textContent = String(ordersCache.filter((o) => o.status === 'Pending').length);
  }
  if (revenueEl) {
    const revenue = ordersCache.reduce((sum, o) => sum + Number(o.total_amount_ngn || 0), 0);
    revenueEl.textContent = formatNaira(revenue);
  }
  if (activitiesEl) activitiesEl.textContent = String(activitiesCache.length);

  const distCountEl = document.getElementById('distributors-tbody');
  if (distributorsEl && distCountEl) {
    const rows = distCountEl.querySelectorAll('tr[data-distributor-row="true"]');
    distributorsEl.textContent = String(rows.length);
  }
}

// ============================================================================
// FACTORY ACTIVITIES CRUD + MEDIA UPLOAD
// ============================================================================
function initActivityImageUpload() {
  const fileInput = document.getElementById('activity-image-file');
  const urlInput = document.getElementById('activity-image-url');
  const statusEl = document.getElementById('activity-upload-status');
  if (!fileInput || !urlInput) return;

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file.', 'error');
      fileInput.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be 5 MB or smaller.', 'error');
      fileInput.value = '';
      return;
    }

    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const safeBase =
      file.name
        .replace(/\.[^/.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .slice(0, 40) || 'activity';
    const filePath = `activities/${Date.now()}-${safeBase}.${ext}`;

    if (statusEl) statusEl.textContent = 'Uploading image...';

    const { error: uploadError } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, file, { cacheControl: '3600', upsert: false });

    if (uploadError) {
      if (statusEl) statusEl.textContent = 'Upload failed.';
      showToast('Image upload failed: ' + uploadError.message, 'error');
      return;
    }

    const { data: publicData } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
    if (publicData?.publicUrl) {
      urlInput.value = publicData.publicUrl;
      if (statusEl) statusEl.textContent = 'Uploaded to factory-media bucket.';
      showToast('Activity image uploaded!', 'success');
    }
  });
}

async function loadAdminActivities() {
  const tbody = document.getElementById('admin-activities-tbody');
  if (!tbody) return;

  let { data, error } = await supabase
    .from('factory_activities')
    .select('*')
    .order('published_at', { ascending: false });

  if (error && /published_at/i.test(error.message)) {
    ({ data, error } = await supabase
      .from('factory_activities')
      .select('*')
      .order('created_at', { ascending: false }));
  }

  if (error) {
    tbody.innerHTML = `<tr><td colspan="4">Error loading activities: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  activitiesCache = data || [];
  if (!activitiesCache.length) {
    tbody.innerHTML = `<tr><td colspan="4">No factory activities published yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = activitiesCache
    .map((act) => {
      const displayDate = act.published_at || act.created_at;
      return `
        <tr>
          <td>
            <strong>${escapeHtml(act.title)}</strong><br />
            <small style="color: var(--text-muted);">${escapeHtml((act.summary || '').slice(0, 90))}</small>
          </td>
          <td><span class="badge badge-info">${escapeHtml(act.category)}</span></td>
          <td>${escapeHtml(formatDate(displayDate))}</td>
          <td>
            <div style="display: flex; gap: 6px; flex-wrap: wrap;">
              <button type="button" class="btn btn-outline btn-sm edit-act-btn" data-id="${act.id}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm del-act-btn" data-id="${act.id}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.edit-act-btn').forEach((btn) => {
    btn.addEventListener('click', () => populateActivityFormForEdit(btn.dataset.id));
  });

  tbody.querySelectorAll('.del-act-btn').forEach((btn) => {
    btn.addEventListener('click', () => deleteActivity(btn.dataset.id));
  });
}

function populateActivityFormForEdit(id) {
  const act = activitiesCache.find((a) => a.id === id);
  const form = document.getElementById('activity-form');
  if (!act || !form) return;

  form.activity_id.value = act.id;
  form.title.value = act.title || '';
  form.category.value = act.category || 'Quality Testing';
  form.image_url.value = act.image_url || '';
  form.summary.value = act.summary || '';
  form.body.value = act.body || '';

  const titleEl = document.getElementById('activity-form-title');
  const cancelBtn = document.getElementById('cancel-edit-activity-btn');
  if (titleEl) titleEl.textContent = 'Edit Factory Activity';
  if (cancelBtn) cancelBtn.style.display = 'inline-flex';
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function resetActivityForm() {
  const form = document.getElementById('activity-form');
  const statusEl = document.getElementById('activity-upload-status');
  const titleEl = document.getElementById('activity-form-title');
  const cancelBtn = document.getElementById('cancel-edit-activity-btn');

  form?.reset();
  if (form?.activity_id) form.activity_id.value = '';
  if (statusEl) statusEl.textContent = '';
  if (titleEl) titleEl.textContent = 'Publish Factory Activity';
  if (cancelBtn) cancelBtn.style.display = 'none';
}

function initActivityForm() {
  const form = document.getElementById('activity-form');
  const cancelBtn = document.getElementById('cancel-edit-activity-btn');
  cancelBtn?.addEventListener('click', resetActivityForm);

  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
    }

    const existingId = (form.activity_id?.value || '').trim();
    const description = (form.description?.value || '').trim();
    const activityDate = form.activity_date?.value || null;

    const payload = {
      title: (form.title?.value || '').trim(),
      category: form.category?.value || 'Production',
      image_url: (form.image_url?.value || '').trim() || null,
      summary: description,
      body: description,
      activity_date: activityDate,
      author_id: currentAdmin.id,
    };

    const query = existingId
      ? supabase.from('factory_activities').update(payload).eq('id', existingId)
      : supabase.from('factory_activities').insert([payload]);

    const { error } = await query;

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Publish Activity';
    }

    if (error) {
      showToast('Failed to save activity: ' + error.message, 'error');
      return;
    }

    // Add any post-save reset/refresh logic you already have here
  });

    showToast(existingId ? 'Activity updated!' : 'Activity published!', 'success');
    resetActivityForm();
    await loadAdminActivities();
    updateKpis();
  });
}

async function deleteActivity(id) {
  if (!confirm('Delete this factory activity post?')) return;

  const { error } = await supabase.from('factory_activities').delete().eq('id', id);
  if (error) {
    showToast('Error deleting activity: ' + error.message, 'error');
    return;
  }

  showToast('Activity deleted.', 'success');
  await loadAdminActivities();
  updateKpis();
}

// ============================================================================
// ORDERS + ORDER STATUS & PAYMENT STATUS MANAGEMENT
// ============================================================================
function getOrderPaymentStatus(ord) {
  if (ord.payment_status && PAYMENT_STATUSES.includes(ord.payment_status)) {
    return ord.payment_status;
  }
  return ord.status === 'Delivered' ? 'Confirmed' : 'Unpaid';
}

function paymentBadgeClass(paymentStatus) {
  switch (paymentStatus) {
    case 'Confirmed':
      return 'badge-success';
    case 'Payment Sent':
      return 'badge-info';
    default:
      return 'badge-warning';
  }
}

function orderBadgeClass(status) {
  switch (status) {
    case 'Delivered':
      return 'badge-success';
    case 'Out for Delivery':
      return 'badge-info';
    case 'Processing':
      return 'badge-warning';
    default:
      return 'badge-warning';
  }
}

async function loadAdminOrders() {
  const tbody = document.getElementById('admin-orders-tbody');
  if (!tbody) return;

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      *,
      profiles (business_name, contact_name, phone, delivery_address),
      order_items (
        quantity,
        unit_price_ngn,
        products (name, pack_size)
      )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="7">Error loading orders: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  ordersCache = orders || [];
  if (!ordersCache.length) {
    tbody.innerHTML = `<tr><td colspan="7">No distributor orders yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = ordersCache
    .map((ord) => {
      const distName = ord.profiles?.business_name || 'Distributor';
      const contact = ord.profiles?.contact_name || '';
      const itemsText = (ord.order_items || [])
        .map((i) => `${i.quantity}× ${escapeHtml(i.products?.name || 'Product')}`)
        .join(', ');
      const currentPaymentStatus = getOrderPaymentStatus(ord);

      const orderOptionsHtml = ORDER_STATUSES.map(
        (st) => `<option value="${st}" ${ord.status === st ? 'selected' : ''}>${st}</option>`
      ).join('');

      const paymentOptionsHtml = PAYMENT_STATUSES.map(
        (ps) => `<option value="${ps}" ${currentPaymentStatus === ps ? 'selected' : ''}>${ps}</option>`
      ).join('');

      return `
        <tr>
          <td><strong>#${escapeHtml(String(ord.id).slice(0, 8).toUpperCase())}</strong><br /><small>${escapeHtml(formatDate(ord.created_at))}</small></td>
          <td><strong>${escapeHtml(distName)}</strong><br /><small>${escapeHtml(contact)}</small></td>
          <td>${itemsText || '—'}${ord.delivery_note ? `<br /><small style="color:var(--text-muted);">Note: ${escapeHtml(ord.delivery_note)}</small>` : ''}</td>
          <td><strong>${formatNaira(ord.total_amount_ngn)}</strong></td>
          <td>
            <span class="badge ${paymentBadgeClass(currentPaymentStatus)}" style="margin-bottom:6px;display:inline-block;">
              ${escapeHtml(currentPaymentStatus)}
            </span><br />
            <select class="form-control payment-status-select" data-order-id="${ord.id}" style="padding:5px 8px;font-size:0.85rem;">
              ${paymentOptionsHtml}
            </select>
          </td>
          <td>
            <span class="badge ${orderBadgeClass(ord.status)}" style="margin-bottom:6px;display:inline-block;">
              ${escapeHtml(ord.status)}
            </span><br />
            <select class="form-control order-status-select" data-order-id="${ord.id}" style="padding:5px 8px;font-size:0.85rem;">
              ${orderOptionsHtml}
            </select>
          </td>
          <td>
            <button type="button" class="btn btn-primary btn-sm save-order-btn" data-order-id="${ord.id}">Save</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.save-order-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleSaveOrderRow(btn.dataset.orderId, btn));
  });
}

async function handleSaveOrderRow(orderId, btn) {
  const ord = ordersCache.find((o) => String(o.id) === String(orderId));
  if (!ord) return;

  const row = btn.closest('tr');
  const statusSelect =
    row?.querySelector('.order-status-select') ||
    document.querySelector(`.order-status-select[data-order-id="${orderId}"]`);
  const paymentSelect =
    row?.querySelector('.payment-status-select') ||
    document.querySelector(`.payment-status-select[data-order-id="${orderId}"]`);

  const previousPaymentStatus = getOrderPaymentStatus(ord);
  const nextStatus = statusSelect?.value || ord.status;
  const nextPaymentStatus = paymentSelect?.value || previousPaymentStatus;

  btn.disabled = true;
  btn.textContent = 'Saving...';

  const { data: updatedRows, error } = await supabase
    .from('orders')
    .update({
      status: nextStatus,
      payment_status: nextPaymentStatus,
    })
    .eq('id', orderId)
    .select();

  btn.disabled = false;
  btn.textContent = 'Save';

  if (error) {
    showToast('Failed to update payment/order status: ' + error.message, 'error');
    return;
  }

  if (!updatedRows || !updatedRows.length) {
    showToast('Update did not apply. Check admin RLS policy on public.orders.', 'error');
    return;
  }

  if (nextStatus !== ord.status || nextPaymentStatus !== previousPaymentStatus) {
    const { error: fnError } = await supabase.functions.invoke('send-order-email', {
      body: {
        eventType: 'status_updated',
        orderId: ord.id,
        distributorId: ord.distributor_id,
        businessName: ord.profiles?.business_name,
        contactName: ord.profiles?.contact_name,
        deliveryAddress: ord.profiles?.delivery_address,
        status: nextStatus,
        paymentStatus: nextPaymentStatus,
        totalAmountNgn: ord.total_amount_ngn,
        paymentAccount: PAYMENT_ACCOUNT,
      },
    });

    if (fnError) {
      console.warn('Status email warning:', fnError.message);
    }
  }

  showToast(
    `Order #${String(orderId).slice(0, 8).toUpperCase()} saved (${nextStatus} · ${nextPaymentStatus}).`,
    'success'
  );
  await loadAdminOrders();
  updateKpis();
}

// ============================================================================
// DISTRIBUTORS & CONTACT MESSAGES
// ============================================================================
async function loadDistributors() {
  const tbody = document.getElementById('distributors-tbody');
  if (!tbody) return;

  let { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false });

  if (error && /created_at/i.test(error.message)) {
    ({ data, error } = await supabase.from('profiles').select('*'));
  }

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5">Error loading accounts: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  const rows = data || [];
  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="5">No registered accounts yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = rows
    .map((p) => `
      <tr data-distributor-row="true">
        <td><strong>${escapeHtml(p.business_name || '—')}</strong></td>
        <td>${escapeHtml(p.contact_name || '—')}</td>
        <td>${escapeHtml(p.phone || '—')}</td>
        <td>${escapeHtml(p.delivery_address || '—')}</td>
        <td><span class="badge ${p.role === 'admin' ? 'badge-success' : 'badge-info'}">${escapeHtml(p.role || 'distributor')}</span></td>
      </tr>
    `)
    .join('');
}

async function loadContactMessages() {
  const tbody = document.getElementById('messages-tbody');
  if (!tbody) return;

  const { data, error } = await supabase
    .from('contact_messages')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="4">Error loading messages: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  const messages = data || [];
  if (!messages.length) {
    tbody.innerHTML = `<tr><td colspan="4">No inquiry messages received yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = messages
    .map((m) => `
      <tr>
        <td>${escapeHtml(formatDate(m.created_at))}</td>
        <td><strong>${escapeHtml(m.sender_name)}</strong><br /><small>${escapeHtml(m.sender_email)}</small></td>
        <td>${escapeHtml(m.subject || 'Inquiry')}</td>
        <td>${escapeHtml(m.message)}</td>
      </tr>
    `)
    .join('');
}
