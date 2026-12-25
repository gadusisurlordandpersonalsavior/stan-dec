// ============================================================================
// STANDEC DRINKING WATER FACTORY - PUBLIC PAGES LOGIC (main.js)
// ============================================================================

import { supabase, formatNaira, formatDate, showToast, escapeHtml } from './supabase-config.js';
import { getSessionAndProfile, logoutUser } from './auth.js';

document.addEventListener('DOMContentLoaded', async () => {
  initMobileNav();
  highlightActiveNav();
  initScrollReveal();
  await renderNavbarAuthState();

  // Page-specific initializers
  if (document.getElementById('home-activities-grid')) {
    await loadActivities('home-activities-grid', 3);
  }
  if (document.getElementById('activities-feed-grid')) {
    await initActivitiesPage();
  }
  if (document.getElementById('products-catalog-grid')) {
    await loadProductsCatalog('products-catalog-grid');
  }
  if (document.getElementById('contact-form')) {
    initContactForm();
  }
});

function initMobileNav() {
  const toggle = document.querySelector('.menu-toggle');
  const navbar = document.querySelector('.navbar');
  if (!toggle || !navbar) return;

  toggle.addEventListener('click', () => {
    navbar.classList.toggle('open');
  });

  document.addEventListener('click', (e) => {
    if (!navbar.contains(e.target)) {
      navbar.classList.remove('open');
    }
  });
}

function highlightActiveNav() {
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-links a').forEach((link) => {
    const href = link.getAttribute('href');
    if (href === currentPath) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });
}

function initScrollReveal() {
  const items = document.querySelectorAll('.reveal');
  if (!items.length) return;

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );

  items.forEach((el) => observer.observe(el));
}

async function renderNavbarAuthState() {
  const navActions = document.querySelector('.nav-actions');
  if (!navActions) return;

  const { session, profile } = await getSessionAndProfile();
  if (session && profile) {
    const dashHref = profile.role === 'admin' ? 'admin.html' : 'distributor-dashboard.html';
    const dashLabel = profile.role === 'admin' ? 'Admin Portal' : 'Distributor Portal';
    navActions.innerHTML = `
      <a href="${dashHref}" class="btn btn-primary btn-sm">${dashLabel}</a>
      <button type="button" id="nav-logout-btn" class="btn btn-outline btn-sm">Logout</button>
    `;
    document.getElementById('nav-logout-btn')?.addEventListener('click', async () => {
      await logoutUser();
    });
  }
}

/**
 * Load public factory activities from Supabase
 */
export async function loadActivities(containerId, limit = null, category = 'All') {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = `
    <div class="loading-state" style="grid-column: 1 / -1;">
      <div class="spinner"></div>
      <p>Loading latest Abuja factory updates...</p>
    </div>
  `;

  let query = supabase
    .from('factory_activities')
    .select('*')
    .order('activity_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (category && category !== 'All') {
    query = query.eq('category', category);
  }
  if (limit) {
    query = query.limit(limit);
  }

  const { data, error } = await query;

  if (error) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p>Could not load factory activities right now. Please check Supabase configuration.</p>
      </div>
    `;
    return;
  }

  if (!data || data.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <h3>No Factory Updates Yet</h3>
        <p>Check back soon for daily production, quality lab, and dispatch updates from our Abuja plant.</p>
      </div>
    `;
    return;
  }

  const fallbackImg = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=900&q=80';

  container.innerHTML = data
    .map((item) => `
      <article class="activity-card">
        <img src="${escapeHtml(item.image_url || fallbackImg)}" alt="${escapeHtml(item.title)}" />
        <div class="activity-body">
          <div class="activity-meta">
            <span class="badge badge-info">${escapeHtml(item.category)}</span>
            <span>${escapeHtml(formatDate(item.activity_date))}</span>
          </div>
          <h3>${escapeHtml(item.title)}</h3>
          <p>${escapeHtml(item.description)}</p>
        </div>
      </article>
    `)
    .join('');
}

async function initActivitiesPage() {
  const filterSelect = document.getElementById('activity-category-filter');
  await loadActivities('activities-feed-grid', null, filterSelect?.value || 'All');

  filterSelect?.addEventListener('change', async (e) => {
    await loadActivities('activities-feed-grid', null, e.target.value);
  });
}

/**
 * Load water products catalog from Supabase for products.html
 */
export async function loadProductsCatalog(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  container.innerHTML = `
    <div class="loading-state" style="grid-column: 1 / -1;">
      <div class="spinner"></div>
      <p>Fetching Standec water products & pricing...</p>
    </div>
  `;

  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('price_ngn', { ascending: true });

  if (error) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p>Unable to load products. Please ensure Supabase tables are set up.</p>
      </div>
    `;
    return;
  }

  if (!data || data.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <h3>No Products Available</h3>
        <p>Our Abuja product catalog is currently being updated.</p>
      </div>
    `;
    return;
  }

  const fallbackImg = 'https://images.unsplash.com/photo-1548839140-29a749e1cf4d?auto=format&fit=crop&w=800&q=80';

  container.innerHTML = data
    .map((prod) => `
      <article class="product-card">
        <img src="${escapeHtml(prod.image_url || fallbackImg)}" alt="${escapeHtml(prod.name)}" />
        <div class="product-body">
          <div class="product-meta">
            <span>${escapeHtml(prod.pack_size)}</span>
            <span class="badge ${prod.in_stock ? 'badge-success' : 'badge-danger'}">
              ${prod.in_stock ? 'In Stock' : 'Out of Stock'}
            </span>
          </div>
          <h3>${escapeHtml(prod.name)}</h3>
          <div class="product-price">
            ${formatNaira(prod.price_ngn)} <span>${escapeHtml(prod.unit_label)}</span>
          </div>
          <div style="margin-top: auto;">
            <a href="distributor-dashboard.html" class="btn btn-primary btn-sm" style="width: 100%;">
              Order via Distributor Portal
            </a>
          </div>
        </div>
      </article>
    `)
    .join('');
}

/**
 * Contact form submission to Supabase contact_messages table
 */
function initContactForm() {
  const form = document.getElementById('contact-form');
  const statusBox = document.getElementById('contact-status');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending Message...';

    const payload = {
      full_name: form.full_name.value.trim(),
      email: form.email.value.trim(),
      phone: form.phone.value.trim(),
      subject: form.subject.value.trim(),
      message: form.message.value.trim(),
    };

    const { error } = await supabase.from('contact_messages').insert([payload]);

    submitBtn.disabled = false;
    submitBtn.textContent = 'Send Message';

    if (error) {
      statusBox.className = 'auth-alert error';
      statusBox.textContent = 'Failed to send message: ' + error.message;
      showToast('Could not send your message.', 'error');
      return;
    }

    form.reset();
    statusBox.className = 'auth-alert success';
    statusBox.textContent = 'Thank you! Your message has been received by our Abuja team.';
    showToast('Message sent successfully!', 'success');
  });
}