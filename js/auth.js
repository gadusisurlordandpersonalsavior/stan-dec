// ============================================================================
// STANDEC DRINKING WATER FACTORY - AUTHENTICATION & ROUTE GUARDS (auth.js)
// ============================================================================

import { supabase, showToast } from './supabase-config.js';

/**
 * Returns current Supabase session and matching row in public.profiles
 */
export async function getSessionAndProfile() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session || !session.user) {
    return { session: null, profile: null };
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', session.user.id)
    .single();

  if (profileError || !profile) {
    return { session, profile: null };
  }

  return { session, profile };
}

/**
 * Sign up a new distributor account + create/update profile row
 */
export async function signUpDistributor({ businessName, contactName, phone, deliveryAddress, email, password }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        business_name: businessName,
        contact_name: contactName,
        phone,
        delivery_address: deliveryAddress,
      },
    },
  });

  if (error) {
    throw error;
  }

  // If session is immediately active (email confirmation disabled), ensure profile row exists
  if (data.user) {
    const { error: upsertError } = await supabase
      .from('profiles')
      .upsert(
        {
          id: data.user.id,
          role: 'distributor',
          business_name: businessName,
          contact_name: contactName,
          phone,
          delivery_address: deliveryAddress,
        },
        { onConflict: 'id' }
      );

    if (upsertError) {
      console.warn('Profile upsert notice:', upsertError.message);
    }
  }

  return data;
}

/**
 * Login user with email & password and return their profile role
 */
export async function loginUser(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    throw error;
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profileError) {
    console.error('Supabase profile query error:', profileError);
    throw new Error(`${profileError.code || 'Error'}: ${profileError.message}`);
  }

  if (!profile) {
    throw new Error(`No profile row returned for auth user ID ${data.user.id}. Check RLS policies on public.profiles.`);
  }

  return { user: data.user, profile };
}

/**
 * Sign out and redirect to login page
 */
export async function logoutUser(redirectTo = 'login.html') {
  await supabase.auth.signOut();
  showToast('You have been logged out.', 'info');
  window.location.href = redirectTo;
}

/**
 * Protect dashboard pages by required role ('distributor' or 'admin')
 */
export async function requireRole(requiredRole) {
  const { session, profile } = await getSessionAndProfile();

  if (!session || !profile) {
    window.location.href = 'login.html';
    return null;
  }

  if (profile.role !== requiredRole) {
    if (profile.role === 'admin') {
      window.location.href = 'admin.html';
    } else {
      window.location.href = 'distributor-dashboard.html';
    }
    return null;
  }

  return { session, profile };
}

// Auto-wire login & signup forms when present
document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    initLoginPage(loginForm);
  }

  const signupForm = document.getElementById('signup-form');
  if (signupForm) {
    initSignupPage(signupForm);
  }
});

function initLoginPage(form) {
  const alertBox = document.getElementById('auth-alert');
  const tabs = document.querySelectorAll('.auth-tab');
  const roleHint = document.getElementById('selected-role-hint');
  let selectedTab = 'distributor';

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      tabs.forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      selectedTab = tab.dataset.role;
      if (roleHint) {
        roleHint.textContent = selectedTab === 'admin'
          ? 'Admin sign-in: accesses factory operations, activities & order management.'
          : 'Distributor sign-in: accesses bulk ordering & Abuja delivery tracking.';
      }
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.className = 'auth-alert';
    alertBox.textContent = '';

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      const email = form.email.value.trim();
      const password = form.password.value;
      const { profile } = await loginUser(email, password);

      showToast(`Welcome back, ${profile.contact_name}!`, 'success');

      if (profile.role === 'admin') {
        window.location.href = 'admin.html';
      } else {
        window.location.href = 'distributor-dashboard.html';
      }
    } catch (err) {
      alertBox.className = 'auth-alert error';
      alertBox.textContent = err.message || 'Invalid email or password.';
      showToast('Sign-in failed.', 'error');
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

function initSignupPage(form) {
  const alertBox = document.getElementById('auth-alert');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    alertBox.className = 'auth-alert';
    alertBox.textContent = '';

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Creating Account...';

    try {
      const payload = {
        businessName: form.business_name.value.trim(),
        contactName: form.contact_name.value.trim(),
        phone: form.phone.value.trim(),
        deliveryAddress: form.delivery_address.value.trim(),
        email: form.email.value.trim(),
        password: form.password.value,
      };

      const data = await signUpDistributor(payload);
      showToast('Distributor account created!', 'success');

      if (data.session) {
        window.location.href = 'distributor-dashboard.html';
      } else {
        alertBox.className = 'auth-alert success';
        alertBox.textContent = 'Registration successful! Please check your email to confirm your account, then sign in.';
        form.reset();
        btn.disabled = false;
        btn.textContent = 'Create Distributor Account';
      }
    } catch (err) {
      alertBox.className = 'auth-alert error';
      alertBox.textContent = err.message || 'Could not complete registration.';
      showToast('Registration failed.', 'error');
      btn.disabled = false;
      btn.textContent = 'Create Distributor Account';
    }
  });
}
document.addEventListener('DOMContentLoaded', () => {
  const forgotLink = document.getElementById('forgot-password-link');
  const emailInput = document.getElementById('login-email'); // change to match your actual email input id

  if (!forgotLink) {
    console.error('Could not find #forgot-password-link in login.html');
    return;
  }

  forgotLink.addEventListener('click', async (e) => {
    e.preventDefault();
    const email = (emailInput?.value || prompt('Enter the email linked to your account:') || '').trim();

    if (!email) {
      showToast('Please enter your account email address first.', 'error');
      return;
    }

    const resetUrl = `${window.location.origin}/reset-password.html`;
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: resetUrl,
    });

    if (error) {
      showToast('Could not send reset email: ' + error.message, 'error');
      return;
    }

    showToast('Password reset link sent! Check your email inbox.', 'success');
  });
});
