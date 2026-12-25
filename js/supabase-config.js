// ============================================================================
// STANDEC DRINKING WATER FACTORY - SUPABASE CLIENT CONFIGURATION
// Replace SUPABASE_URL and SUPABASE_ANON_KEY with your Supabase project values.
// ============================================================================

export const SUPABASE_URL = 'https://abtumvayxzicvtmnuhmj.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_QBPZcuf17D6CK1dTHjtOUw_aqld_OX9';

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Format numeric values into Nigerian Naira (₦)
 */
export function formatNaira(amount) {
  const numeric = Number(amount || 0);
  return '₦' + numeric.toLocaleString('en-NG', {
    minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Format ISO date string into readable Abuja/NG date
 */
export function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Display toast notification in top-right corner
 */
export function showToast(message, type = 'info') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(24px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 3600);
}

/**
 * Escape HTML to prevent XSS in dynamic templates
 */
export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}