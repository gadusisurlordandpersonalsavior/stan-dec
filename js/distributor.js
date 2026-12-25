// ============================================================================
// STANDEC DRINKING WATER FACTORY - DISTRIBUTOR PORTAL LOGIC (distributor.js)
// ============================================================================

import { supabase, formatNaira, formatDate, showToast, escapeHtml } from './supabase-config.js';
import { requireRole, logoutUser } from './auth.js';

const PAYMENT_ACCOUNT = {
  bankName: 'Opay',
  accountName: 'Valentina Dike',
  accountNumber: '9139988136',
  whatsappNumber: '2348028602863',
};

let currentProfile = null;
let currentUserEmail = '';
let productsList = [];
let ordersList = [];
let cart = {}; // { [productId]: quantity }

document.addEventListener('DOMContentLoaded', async () => {
  const auth = await requireRole('distributor');
  if (!auth) return;

  currentProfile = auth.profile;
  const { data: userData } = await supabase.auth.getUser();
  currentUserEmail = userData?.user?.email || '';

  populateUserInfo();
  initSidebarNavigation();
  initProfileForm();
  initPlaceOrderHandler();

  await Promise.all([loadOrderProducts(), loadMyOrders()]);
});

function buildWhatsAppConfirmUrl({ orderCode = '', amountNgn = 0, businessName = '' } = {}) {
  const parts = ['Hello Standec Water, I want to confirm payment'];
  if (orderCode) parts.push(`for Order #${orderCode}`);
  if (amountNgn > 0) parts.push(`of ${formatNaira(amountNgn)}`);
  if (businessName) parts.push(`(${businessName})`);
  parts.push(`to ${PAYMENT_ACCOUNT.bankName} - ${PAYMENT_ACCOUNT.accountName} (${PAYMENT_ACCOUNT.accountNumber}).`);
  return `https://wa.me/${PAYMENT_ACCOUNT.whatsappNumber}?text=${encodeURIComponent(parts.join(' '))}`;
}

function updateCheckoutWhatsAppLink() {
  const checkoutWaBtn = document.getElementById('checkout-whatsapp-confirm-btn');
  if (!checkoutWaBtn) return;

  checkoutWaBtn.href = buildWhatsAppConfirmUrl({
    amountNgn: calculateCartTotal(),
    businessName: currentProfile?.business_name || '',
  });
}

function populateUserInfo() {
  const nameEl = document.getElementById('dist-sidebar-name');
  const bizEl = document.getElementById('dist-business-heading');
  if (nameEl) nameEl.textContent = currentProfile.contact_name || 'Distributor';
  if (bizEl) bizEl.textContent = currentProfile.business_name || 'Abuja Distributor';

  const form = document.getElementById('dist-profile-form');
  if (form) {
    form.business_name.value = currentProfile.business_name || '';
    form.contact_name.value = currentProfile.contact_name || '';
    form.phone.value = currentProfile.phone || '';
    form.delivery_address.value = currentProfile.delivery_address || '';
  }

  updateCheckoutWhatsAppLink();
}

function initSidebarNavigation() {
  const sidebar = document.getElementById('dashboard-sidebar');
  const toggleBtn = document.getElementById('mobile-sidebar-btn');
  toggleBtn?.addEventListener('click', () => sidebar?.classList.toggle('open'));

  document.querySelectorAll('.sidebar-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sidebar-btn[data-tab]').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      const targetPanel = document.getElementById(`tab-${btn.dataset.tab}`);
      targetPanel?.classList.add('active');
      sidebar?.classList.remove('open');
    });
  });

  document.getElementById('dist-logout-btn')?.addEventListener('click', async () => {
    await logoutUser();
  });
}

async function loadOrderProducts() {
  const tbody = document.getElementById('order-products-tbody');
  if (!tbody) return;

  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('price_ngn', { ascending: true });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="5">Error loading products: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  productsList = data || [];
  if (!productsList.length) {
    tbody.innerHTML = `<tr><td colspan="5">No products available.</td></tr>`;
    return;
  }

  tbody.innerHTML = productsList
    .map((p) => {
      const qty = cart[p.id] || 0;
      return `
        <tr>
          <td>
            <strong>${escapeHtml(p.name)}</strong><br />
            <small style="color: var(--text-muted);">${escapeHtml(p.pack_size)}</small>
          </td>
          <td>${formatNaira(p.price_ngn)} <small>${escapeHtml(p.unit_label)}</small></td>
          <td>
            <span class="badge ${p.in_stock ? 'badge-success' : 'badge-danger'}">
              ${p.in_stock ? 'Available' : 'Out of Stock'}
            </span>
          </td>
          <td>
            <div class="qty-control">
              <button type="button" class="qty-minus" data-id="${p.id}" ${!p.in_stock ? 'disabled' : ''}>-</button>
              <input type="number" min="0" value="${qty}" data-id="${p.id}" class="qty-input" ${!p.in_stock ? 'disabled' : ''} />
              <button type="button" class="qty-plus" data-id="${p.id}" ${!p.in_stock ? 'disabled' : ''}>+</button>
            </div>
          </td>
          <td><strong id="row-subtotal-${p.id}">${formatNaira(qty * Number(p.price_ngn))}</strong></td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.qty-plus').forEach((btn) => {
    btn.addEventListener('click', () => setQuantity(btn.dataset.id, (cart[btn.dataset.id] || 0) + 1));
  });

  tbody.querySelectorAll('.qty-minus').forEach((btn) => {
    btn.addEventListener('click', () => setQuantity(btn.dataset.id, Math.max(0, (cart[btn.dataset.id] || 0) - 1)));
  });

  tbody.querySelectorAll('.qty-input').forEach((input) => {
    input.addEventListener('change', () => {
      const val = Math.max(0, parseInt(input.value, 10) || 0);
      setQuantity(input.dataset.id, val);
    });
  });

  renderCartSummary();
}

function setQuantity(productId, quantity) {
  if (quantity <= 0) {
    delete cart[productId];
  } else {
    cart[productId] = quantity;
  }

  const input = document.querySelector(`.qty-input[data-id="${productId}"]`);
  if (input) input.value = quantity;

  const prod = productsList.find((p) => p.id === productId);
  const subEl = document.getElementById(`row-subtotal-${productId}`);
  if (prod && subEl) {
    subEl.textContent = formatNaira(quantity * Number(prod.price_ngn));
  }

  renderCartSummary();
}

function calculateCartTotal() {
  return Object.entries(cart).reduce((sum, [prodId, qty]) => {
    const prod = productsList.find((p) => p.id === prodId);
    if (!prod || qty <= 0) return sum;
    return sum + Number(prod.price_ngn) * qty;
  }, 0);
}

function renderCartSummary() {
  const listEl = document.getElementById('cart-items-list');
  const totalEl = document.getElementById('cart-total-amount');
  const submitBtn = document.getElementById('place-order-btn');
  if (!listEl || !totalEl) return;

  const entries = Object.entries(cart).filter(([, qty]) => qty > 0);

  if (!entries.length) {
    listEl.innerHTML = `<p style="color: var(--text-muted); font-size: 0.9rem;">No water packs added yet.</p>`;
    totalEl.textContent = formatNaira(0);
    if (submitBtn) submitBtn.disabled = true;
    updateCheckoutWhatsAppLink();
    return;
  }

  listEl.innerHTML = entries
    .map(([prodId, qty]) => {
      const prod = productsList.find((p) => p.id === prodId);
      if (!prod) return '';
      const lineTotal = Number(prod.price_ngn) * qty;
      return `
        <div class="cart-item-row">
          <div>
            <strong>${escapeHtml(prod.name)}</strong><br />
            <small style="color: var(--text-muted);">${qty} × ${formatNaira(prod.price_ngn)}</small>
          </div>
          <strong>${formatNaira(lineTotal)}</strong>
        </div>
      `;
    })
    .join('');

  totalEl.textContent = formatNaira(calculateCartTotal());
  if (submitBtn) submitBtn.disabled = false;
  updateCheckoutWhatsAppLink();
}

function initPlaceOrderHandler() {
  const btn = document.getElementById('place-order-btn');
  const noteInput = document.getElementById('order-delivery-note');
  if (!btn) return;

  btn.addEventListener('click', async () => {
    const entries = Object.entries(cart).filter(([, qty]) => qty > 0);
    if (!entries.length) {
      showToast('Add at least one product to your order.', 'error');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Submitting Order...';

    const totalAmount = calculateCartTotal();
    const deliveryNote = noteInput ? noteInput.value.trim() : '';

    const { data: orderData, error: orderError } = await supabase
      .from('orders')
      .insert([
        {
          distributor_id: currentProfile.id,
          total_amount_ngn: totalAmount,
          status: 'Pending',
          delivery_note: deliveryNote,
        },
      ])
      .select()
      .single();

    if (orderError || !orderData) {
      showToast('Failed to place order: ' + (orderError?.message || 'Unknown error'), 'error');
      btn.disabled = false;
      btn.textContent = 'Submit Order';
      return;
    }

    const itemsPayload = entries.map(([prodId, qty]) => {
      const prod = productsList.find((p) => p.id === prodId);
      return {
        order_id: orderData.id,
        product_id: prodId,
        quantity: qty,
        unit_price_ngn: Number(prod.price_ngn),
      };
    });

    const { error: itemsError } = await supabase.from('order_items').insert(itemsPayload);

    btn.disabled = false;
    btn.textContent = 'Submit Order';

    if (itemsError) {
      showToast('Order created, but line items failed: ' + itemsError.message, 'error');
      return;
    }

    const orderItemsSummary = itemsPayload.map((item) => {
      const prod = productsList.find((p) => p.id === item.product_id);
      return {
        name: prod?.name || 'Water Product',
        packSize: prod?.pack_size || '',
        quantity: item.quantity,
        unitPriceNgn: item.unit_price_ngn,
        lineTotalNgn: Number(item.quantity) * Number(item.unit_price_ngn),
      };
    });

    const { error: fnError } = await supabase.functions.invoke('send-order-email', {
      body: {
        eventType: 'order_placed',
        orderId: orderData.id,
        distributorId: currentProfile.id,
        distributorEmail: currentUserEmail,
        businessName: currentProfile.business_name,
        contactName: currentProfile.contact_name,
        deliveryAddress: currentProfile.delivery_address,
        deliveryNote,
        status: orderData.status,
        totalAmountNgn: totalAmount,
        items: orderItemsSummary,
        paymentAccount: PAYMENT_ACCOUNT,
      },
    });

    if (fnError) {
      console.warn('Order email function warning:', fnError.message);
    }

    const orderCode = orderData.id.slice(0, 8).toUpperCase();
    const waBox = document.getElementById('last-order-whatsapp-box');
    const waText = document.getElementById('last-order-whatsapp-text');
    const waLink = document.getElementById('last-order-whatsapp-link');

    if (waBox && waText && waLink) {
      waText.textContent = `Order #${orderCode} placed (${formatNaira(totalAmount)}). Transfer to ${PAYMENT_ACCOUNT.bankName} - ${PAYMENT_ACCOUNT.accountNumber} (${PAYMENT_ACCOUNT.accountName}), then confirm on WhatsApp.`;
      waLink.href = buildWhatsAppConfirmUrl({
        orderCode,
        amountNgn: totalAmount,
        businessName: currentProfile.business_name,
      });
      waBox.style.display = 'block';
    }

    cart = {};
    if (noteInput) noteInput.value = '';
    await loadOrderProducts();
    await loadMyOrders();
    showToast(
      `Order #${orderCode} placed! Pay ${formatNaira(totalAmount)} to ${PAYMENT_ACCOUNT.bankName} — ${PAYMENT_ACCOUNT.accountNumber} (${PAYMENT_ACCOUNT.accountName}).`,
      'success'
    );
  });
}

async function loadMyOrders() {
  const tbody = document.getElementById('my-orders-tbody');
  if (!tbody) return;

  const { data: orders, error } = await supabase
    .from('orders')
    .select(`
      *,
      order_items (
        quantity,
        unit_price_ngn,
        products (name, pack_size)
      )
    `)
    .eq('distributor_id', currentProfile.id)
    .order('created_at', { ascending: false });

  ordersList = orders || [];
  const totalOrdersEl = document.getElementById('dist-kpi-orders');
  const activeOrdersEl = document.getElementById('dist-kpi-active');
  const spentEl = document.getElementById('dist-kpi-spent');

  if (totalOrdersEl) totalOrdersEl.textContent = String(ordersList.length);
  if (activeOrdersEl) {
    activeOrdersEl.textContent = String(ordersList.filter((o) => o.status !== 'Delivered').length);
  }
  if (spentEl) {
    const totalSpent = ordersList.reduce((sum, o) => sum + Number(o.total_amount_ngn || 0), 0);
    spentEl.textContent = formatNaira(totalSpent);
  }

  if (error) {
    tbody.innerHTML = `<tr><td colspan="6">Error loading orders: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  if (!ordersList.length) {
    tbody.innerHTML = `<tr><td colspan="6">No orders placed yet. Use the Place Bulk Order tab to order water packs.</td></tr>`;
    return;
  }

  tbody.innerHTML = ordersList
    .map((ord) => {
      const itemsSummary = (ord.order_items || [])
        .map((item) => `${item.quantity}× ${escapeHtml(item.products?.name || 'Item')}`)
        .join(', ');

      return `
        <tr>
          <td><strong>#${escapeHtml(ord.id.slice(0, 8).toUpperCase())}</strong></td>
          <td>${escapeHtml(formatDate(ord.created_at))}</td>
          <td>${itemsSummary || '—'}</td>
          <td><strong>${formatNaira(ord.total_amount_ngn)}</strong></td>
          <td><span class="badge ${statusBadgeClass(ord.status)}">${escapeHtml(ord.status)}</span></td>
          <td>
            <button type="button" class="btn btn-outline btn-sm invoice-btn" data-id="${ord.id}">PDF Invoice</button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.invoice-btn').forEach((btn) => {
    btn.addEventListener('click', () => openInvoicePdf(btn.dataset.id));
  });
}

function getPaymentStatusLabel(orderStatus) {
  return orderStatus === 'Delivered' ? 'Paid / Delivered' : 'Pending Bank Transfer';
}

function openInvoicePdf(orderId) {
  const ord = ordersList.find((o) => o.id === orderId);
  if (!ord) return;

  const orderCode = ord.id.slice(0, 8).toUpperCase();
  const paymentStatus = getPaymentStatusLabel(ord.status);
  const isPaid = ord.status === 'Delivered';
  const whatsappConfirmHref = buildWhatsAppConfirmUrl({
    orderCode,
    amountNgn: Number(ord.total_amount_ngn || 0),
    businessName: currentProfile.business_name,
  });

  const rowsHtml = (ord.order_items || [])
    .map((item) => {
      const lineTotal = Number(item.quantity) * Number(item.unit_price_ngn);
      return `
        <tr>
          <td>${escapeHtml(item.products?.name || 'Water Product')} (${escapeHtml(item.products?.pack_size || '')})</td>
          <td>${Number(item.quantity)}</td>
          <td>${formatNaira(item.unit_price_ngn)}</td>
          <td>${formatNaira(lineTotal)}</td>
        </tr>
      `;
    })
    .join('');

  const win = window.open('', '_blank', 'width=800,height=900');
  if (!win) {
    showToast('Please allow pop-ups to generate your PDF invoice.', 'error');
    return;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8" />
      <title>Invoice #${escapeHtml(orderCode)} - Standec Water</title>
      <style>
        body { font-family: Arial, sans-serif; color: #0B2545; padding: 36px; max-width: 740px; margin: 0 auto; }
        .top { display: flex; justify-content: space-between; border-bottom: 2px solid #0077B6; padding-bottom: 16px; margin-bottom: 24px; }
        .meta-grid { display: flex; justify-content: space-between; gap: 20px; margin-bottom: 16px; }
        .pay-box { margin-top: 20px; padding: 14px 16px; background: #F4FAFF; border: 1px solid #DCE9F5; border-radius: 8px; }
        .status-pill { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 0.85rem; font-weight: bold; background: ${isPaid ? '#DCFCE7' : '#FEF3C7'}; color: ${isPaid ? '#166534' : '#92400E'}; }
        .wa-btn { display: inline-block; margin-top: 12px; padding: 9px 15px; background: #16A34A; color: #fff; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 0.9rem; }
        table { width: 100%; border-collapse: collapse; margin-top: 18px; }
        th, td { border-bottom: 1px solid #DCE9F5; padding: 10px; text-align: left; }
        th { background: #F4FAFF; }
        .total { text-align: right; font-size: 1.3rem; font-weight: bold; margin-top: 20px; }
        @media print { .no-print { display: none; } }
      </style>
    </head>
    <body>
      <div class="top">
        <div>
          <h2 style="margin:0;">Standec Drinking Water Factory</h2>
          <p style="margin:4px 0 0;color:#5B6B82;">Plot 14 Idu Industrial Layout, Abuja, FCT</p>
        </div>
        <div style="text-align:right;">
          <strong>INVOICE #${escapeHtml(orderCode)}</strong><br />
          <span>Date: ${escapeHtml(formatDate(ord.created_at))}</span><br />
          <span>Order Status: ${escapeHtml(ord.status)}</span>
        </div>
      </div>

      <div class="meta-grid">
        <div>
          <p style="margin:4px 0;"><strong>Distributor:</strong> ${escapeHtml(currentProfile.business_name)} (${escapeHtml(currentProfile.contact_name)})</p>
          <p style="margin:4px 0;"><strong>Delivery Address:</strong> ${escapeHtml(currentProfile.delivery_address)} | <strong>Phone:</strong> ${escapeHtml(currentProfile.phone)}</p>
          ${ord.delivery_note ? `<p style="margin:4px 0;"><strong>Delivery Note:</strong> ${escapeHtml(ord.delivery_note)}</p>` : ''}
        </div>
        <div style="text-align:right;">
          <div style="margin-bottom:4px;"><strong>Payment Status</strong></div>
          <span class="status-pill">${escapeHtml(paymentStatus)}</span>
        </div>
      </div>

      <table>
        <thead>
          <tr><th>Item</th><th>Qty</th><th>Unit Price</th><th>Line Total</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="total">Total Due: ${formatNaira(ord.total_amount_ngn)}</div>

      <div class="pay-box">
        <strong>Designated Bank Transfer Details</strong>
        <p style="margin:8px 0 2px;"><strong>Bank Name:</strong> ${escapeHtml(PAYMENT_ACCOUNT.bankName)}</p>
        <p style="margin:2px 0;"><strong>Account Name:</strong> ${escapeHtml(PAYMENT_ACCOUNT.accountName)}</p>
        <p style="margin:2px 0;"><strong>Account Number:</strong> ${escapeHtml(PAYMENT_ACCOUNT.accountNumber)}</p>
        <p style="margin:8px 0 0;font-size:0.88rem;color:#5B6B82;">
          Use Invoice/Order <strong>#${escapeHtml(orderCode)}</strong> as the transfer narration/reference.
        </p>
        <a
          class="wa-btn no-print"
          href="${escapeHtml(whatsappConfirmHref)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          Confirm Payment on WhatsApp
        </a>
      </div>

      <div class="no-print" style="margin-top:24px;">
        <button onclick="window.print()" style="padding:10px 18px;background:#0077B6;color:#fff;border:none;border-radius:6px;cursor:pointer;">Print / Save as PDF</button>
      </div>
    </body>
    </html>
  `);
  win.document.close();
}

function statusBadgeClass(status) {
  switch (status) {
    case 'Delivered': return 'badge-success';
    case 'Out for Delivery': return 'badge-info';
    case 'Processing': return 'badge-warning';
    default: return 'badge-warning';
  }
}

function initProfileForm() {
  const form = document.getElementById('dist-profile-form');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    const updates = {
      business_name: form.business_name.value.trim(),
      contact_name: form.contact_name.value.trim(),
      phone: form.phone.value.trim(),
      delivery_address: form.delivery_address.value.trim(),
    };

    const { error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', currentProfile.id);

    btn.disabled = false;
    btn.textContent = 'Update Profile';

    if (error) {
      showToast('Failed to update profile: ' + error.message, 'error');
      return;
    }

    currentProfile = { ...currentProfile, ...updates };
    populateUserInfo();
    showToast('Distributor profile updated!', 'success');
  });
}
const closeBtn = document.getElementById('close-sidebar-btn');
const backdrop = document.getElementById('sidebar-backdrop');

function setSidebarOpen(isOpen) {
  sidebar?.classList.toggle('open', isOpen);
  backdrop?.classList.toggle('visible', isOpen);
}

toggleBtn?.addEventListener('click', () => {
  const nextOpen = !sidebar?.classList.contains('open');
  setSidebarOpen(nextOpen);
});

closeBtn?.addEventListener('click', () => setSidebarOpen(false));
backdrop?.addEventListener('click', () => setSidebarOpen(false));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setSidebarOpen(false);
});