import { supabase } from "./supabase-config.js";
import { observeReveals } from "./animations.js";

// DOM references
const authModal = document.getElementById("auth-modal");
const authForm = document.getElementById("auth-form");
const btnOpenAuth = document.getElementById("btn-open-auth");
const btnCloseAuth = document.getElementById("btn-close-auth");
const btnLogout = document.getElementById("btn-logout");
const btnToggleAuth = document.getElementById("btn-toggle-auth");
const authError = document.getElementById("auth-error");
const portalSection = document.getElementById("portal-section");
const activitiesFeed = document.getElementById("activities-feed");
const distributorOrdersList = document.getElementById("distributor-orders-list");
const adminOrdersList = document.getElementById("admin-orders-list");

let isSignup = false;
let currentUser = null;

// Modal controls
btnOpenAuth.addEventListener("click", () => authModal.classList.remove("hidden"));
btnCloseAuth.addEventListener("click", () => authModal.classList.add("hidden"));
btnToggleAuth.addEventListener("click", () => {
  isSignup = !isSignup;
  document.getElementById("auth-heading").textContent = isSignup
    ? "Create Distributor Account"
    : "Distributor / Admin Login";
  document.getElementById("auth-submit-btn").textContent = isSignup ? "Sign Up" : "Login";
  document.getElementById("auth-switch-text").textContent = isSignup
    ? "Already have an account?"
    : "New distributor?";
  btnToggleAuth.textContent = isSignup ? "Login instead" : "Create an account";
});

// Auth submit (Sign Up / Login)
authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.textContent = "";
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;

  const { error } = isSignup
    ? await supabase.auth.signUp({ email, password })
    : await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    authError.textContent = error.message;
    return;
  }

  authModal.classList.add("hidden");
  authForm.reset();
});

btnLogout.addEventListener("click", async () => {
  await supabase.auth.signOut();
});

// Switch views inside portal
document.getElementById("tab-distributor").addEventListener("click", () => {
  document.getElementById("distributor-view").classList.remove("hidden");
  document.getElementById("admin-view").classList.add("hidden");
});
document.getElementById("tab-admin").addEventListener("click", () => {
  document.getElementById("admin-view").classList.remove("hidden");
  document.getElementById("distributor-view").classList.add("hidden");
});

// Load & render Daily Factory Activities
async function loadActivities() {
  const { data, error } = await supabase
    .from("activities")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    activitiesFeed.innerHTML = `<p class="error-text">Could not load updates: ${error.message}</p>`;
    return;
  }

  if (!data || data.length === 0) {
    activitiesFeed.innerHTML = `<p class="muted">No factory updates posted yet today.</p>`;
    return;
  }

  activitiesFeed.innerHTML = "";
  data.forEach((item) => {
    const card = document.createElement("div");
    card.className = "activity-card reveal fade-up";
    card.innerHTML = `
      <span class="badge" style="background:#e0f2fe;color:#0c4a6e;margin-bottom:8px;">${escapeHtml(item.category)}</span>
      <h3>${escapeHtml(item.title)}</h3>
      <p class="muted">${escapeHtml(item.description)}</p>
    `;
    activitiesFeed.appendChild(card);
  });
  observeReveals(activitiesFeed);
}

// Load & render Distributor + Admin Orders
async function loadOrders() {
  if (!currentUser) {
    distributorOrdersList.innerHTML = "";
    adminOrdersList.innerHTML = "";
    return;
  }

  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    distributorOrdersList.innerHTML = `<p class="error-text">${error.message}</p>`;
    return;
  }

  distributorOrdersList.innerHTML = "";
  adminOrdersList.innerHTML = "";

  (data || []).forEach((o) => {
    // Distributor's own orders
    if (o.user_id === currentUser.id) {
      const div = document.createElement("div");
      div.className = "list-item";
      div.innerHTML = `
        <strong>${escapeHtml(o.product)}</strong> × ${o.qty} — ₦${Number(o.total).toLocaleString()}<br>
        <small>${escapeHtml(o.zone)} • Status: <b>${escapeHtml(o.status)}</b></small>
      `;
      distributorOrdersList.appendChild(div);
    }

    // Admin view of all orders
    const adminDiv = document.createElement("div");
    adminDiv.className = "list-item";
    adminDiv.innerHTML = `
      <strong>${escapeHtml(o.product)}</strong> × ${o.qty} (₦${Number(o.total).toLocaleString()})<br>
      <small>${escapeHtml(o.email)} • ${escapeHtml(o.zone)} • Status: <b>${escapeHtml(o.status)}</b></small><br>
      <select data-id="${o.id}" class="status-select" style="margin-top:6px;">
        <option ${o.status === "Pending" ? "selected" : ""}>Pending</option>
        <option ${o.status === "Processing" ? "selected" : ""}>Processing</option>
        <option ${o.status === "Dispatched" ? "selected" : ""}>Dispatched</option>
        <option ${o.status === "Delivered" ? "selected" : ""}>Delivered</option>
      </select>
    `;
    adminOrdersList.appendChild(adminDiv);
  });

  document.querySelectorAll(".status-select").forEach((sel) => {
    sel.addEventListener("change", async (e) => {
      const id = e.target.dataset.id;
      const status = e.target.value;
      const { error: updateErr } = await supabase
        .from("orders")
        .update({ status })
        .eq("id", id);

      if (updateErr) {
        alert(`Failed to update status: ${updateErr.message}`);
      }
    });
  });
}

// Post new factory activity (Admin)
document.getElementById("activity-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const { error } = await supabase.from("activities").insert({
    title: document.getElementById("act-title").value.trim(),
    category: document.getElementById("act-category").value,
    description: document.getElementById("act-desc").value.trim()
  });

  if (error) {
    alert(`Could not publish update: ${error.message}`);
    return;
  }

  e.target.reset();
});

// Place wholesale order (Distributor)
document.getElementById("order-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const [product, priceStr] = document.getElementById("order-product").value.split("|");
  const qty = Number(document.getElementById("order-qty").value);

  const { error } = await supabase.from("orders").insert({
    user_id: currentUser.id,
    email: currentUser.email,
    product,
    qty,
    total: Number(priceStr) * qty,
    zone: document.getElementById("order-zone").value,
    status: "Pending"
  });

  if (error) {
    alert(`Could not submit order: ${error.message}`);
    return;
  }

  e.target.reset();
});

// Prevent XSS when rendering user/admin text
function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Auth state listener
supabase.auth.onAuthStateChange((_event, session) => {
  currentUser = session?.user ?? null;
  if (currentUser) {
    btnOpenAuth.classList.add("hidden");
    btnLogout.classList.remove("hidden");
    portalSection.classList.remove("hidden");
    document.getElementById("portal-user-info").textContent = `Signed in as ${currentUser.email}`;
    loadOrders();
  } else {
    btnOpenAuth.classList.remove("hidden");
    btnLogout.classList.add("hidden");
    portalSection.classList.add("hidden");
    loadOrders();
  }
});

// Initial load + Realtime subscriptions
loadActivities();

supabase
  .channel("public:activities")
  .on("postgres_changes", { event: "*", schema: "public", table: "activities" }, loadActivities)
  .subscribe();

supabase
  .channel("public:orders")
  .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, loadOrders)
  .subscribe();