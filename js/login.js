// js/login.js — Unified Donor, Staff & Admin Login + Password Eye Toggle + Loading Screen
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

/* ==========================================================================
   Loading screen (injected by this script, so no HTML or CSS edits are needed)
   ========================================================================== */
const MIN_LOADER_MS = 1500; // minimum time the loading screen stays visible

const LOADER_MESSAGES = {
  donor: 'Opening your donor portal…',
  staff: 'Opening your staff station…',
  admin: 'Opening the admin console…'
};

function injectLoader() {
  if (document.getElementById('pageLoader')) return;

  const style = document.createElement('style');
  style.textContent = `
    .page-loader {
      position: fixed;
      inset: 0;
      z-index: 99999;
      display: none;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      background: linear-gradient(180deg, #FFF1FA 0%, #FFF8F5 50%, #FFFFFF 100%);
    }
    .page-loader.is-visible { display: flex; }
    .page-loader-spinner {
      width: 46px;
      height: 46px;
      border: 4px solid rgba(229, 57, 53, 0.15);
      border-top-color: #E53935;
      border-radius: 50%;
      animation: loaderSpin 0.8s linear infinite !important;
    }
    .page-loader-text {
      font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
      font-size: 13px;
      font-weight: 500;
      color: #6B7280;
    }
    @keyframes loaderSpin { to { transform: rotate(360deg); } }
  `;
  document.head.appendChild(style);

  const loader = document.createElement('div');
  loader.id = 'pageLoader';
  loader.className = 'page-loader';
  loader.setAttribute('role', 'status');
  loader.setAttribute('aria-live', 'polite');
  loader.setAttribute('aria-hidden', 'true');
  loader.innerHTML = `
    <div class="page-loader-spinner" aria-hidden="true"></div>
    <p class="page-loader-text" id="pageLoaderText">Signing you in…</p>
  `;
  document.body.appendChild(loader);
}

function showLoader(message) {
  const loader = document.getElementById('pageLoader');
  const text = document.getElementById('pageLoaderText');
  if (!loader) return;
  if (text && message) text.textContent = message;
  loader.classList.add('is-visible');
  loader.setAttribute('aria-hidden', 'false');
}

function hideLoader() {
  const loader = document.getElementById('pageLoader');
  if (!loader) return;
  loader.classList.remove('is-visible');
  loader.setAttribute('aria-hidden', 'true');
}

function setLoaderText(message) {
  const text = document.getElementById('pageLoaderText');
  if (text) text.textContent = message;
}

/* ==========================================================================
   Password visibility toggles (unchanged)
   ========================================================================== */
function wirePasswordVisibilityToggles() {
  document.querySelectorAll('input[type="password"]').forEach((pwdInput) => {
    const wrapper = pwdInput.parentElement;
    if (!wrapper) return;

    const toggleBtn =
      wrapper.querySelector('button[type="button"], .toggle-password, .eye-btn, [data-toggle-password]') ||
      Array.from(wrapper.querySelectorAll('span, i, svg')).find((el) => {
        const txt = el.textContent.trim().toLowerCase();
        return (
          txt === 'visibility' ||
          txt === 'visibility_off' ||
          el.className?.toString().includes('eye')
        );
      });

    if (!toggleBtn) return;

    toggleBtn.style.pointerEvents = 'auto';
    toggleBtn.style.cursor = 'pointer';
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const isHidden = pwdInput.type === 'password';
      pwdInput.type = isHidden ? 'text' : 'password';

      const iconSpan = toggleBtn.classList?.contains('material-symbols-outlined')
        ? toggleBtn
        : toggleBtn.querySelector('.material-symbols-outlined');
      if (iconSpan) {
        iconSpan.textContent = isHidden ? 'visibility_off' : 'visibility';
      }

      const faIcon = toggleBtn.tagName === 'I' ? toggleBtn : toggleBtn.querySelector('i');
      if (faIcon) {
        faIcon.classList.toggle('fa-eye', !isHidden);
        faIcon.classList.toggle('fa-eye-slash', isHidden);
      }

      toggleBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    });
  });
}

/* ==========================================================================
   Login
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  injectLoader();
  wirePasswordVisibilityToggles();

  // Restore the page if the browser returns here via the Back button (bfcache)
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) hideLoader();
  });

  const loginForm = document.getElementById('login-form') || document.querySelector('form');
  if (!loginForm) return;
  const loadingScreen = document.getElementById('loadingScreen');
  const loadingText = document.getElementById('loginLoadingText');
  const loadingSubtext = document.getElementById('loginLoadingSubtext');
  const loadingBarFill = document.getElementById('loginLoadingBarFill');
  let loadingHideTimer = null;
  let signInInProgress = false;

  function setLoadingStep(title, subtitle, progress) {
    if (loadingText) loadingText.textContent = title;
    if (loadingSubtext) loadingSubtext.textContent = subtitle;
    if (loadingBarFill) loadingBarFill.style.width = `${progress}%`;
  }

  function showLoading(title, subtitle, progress) {
    if (!loadingScreen) return;
    if (loadingHideTimer) {
      clearTimeout(loadingHideTimer);
      loadingHideTimer = null;
    }
    loadingScreen.hidden = false;
    loadingScreen.setAttribute('aria-hidden', 'false');
    loadingScreen.classList.add('is-visible');
    setLoadingStep(title, subtitle, progress);
  }

  function hideLoading() {
    if (!loadingScreen) return;
    loadingScreen.classList.remove('is-visible');
    loadingScreen.setAttribute('aria-hidden', 'true');
    if (loadingHideTimer) clearTimeout(loadingHideTimer);
    loadingHideTimer = setTimeout(() => {
      loadingScreen.hidden = true;
      if (loadingBarFill) loadingBarFill.style.width = '0%';
      loadingHideTimer = null;
    }, 250);
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const withTimeout = (promise, ms, timeoutMessage) => Promise.race([
    promise,
    wait(ms).then(() => {
      throw new Error(timeoutMessage);
    })
  ]);

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (signInInProgress) return;

    const email = (
      document.getElementById('email')?.value ||
      loginForm.querySelector('input[type="email"]')?.value ||
      ''
    ).trim();
    const password = (
      document.getElementById('password')?.value ||
      loginForm.querySelector('input[type="password"], input[name="password"]')?.value ||
      ''
    );

    if (!email || !password) {
      showToast('Please enter both your email and password.', 'error');
      return;
    }

    signInInProgress = true;
    showLoading('Signing you in...', 'Verifying your credentials.', 15);

    const submitBtn = loginForm.querySelector('button[type="submit"]');
    const originalHtml = submitBtn?.innerHTML;
    let redirecting = false;

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';
    }

    try {
      const { data, error } = await withTimeout(
        supabase.auth.signInWithPassword({ email, password }),
        15000,
        'The sign-in request timed out.'
      );
      if (error) {
        hideLoading();
        showToast(error.message, 'error');
        signInInProgress = false;
        return;
      }

<<<<<<< Updated upstream
      setLoadingStep('Welcome back!', 'Securing your session.', 45);
      await wait(250);
      setLoadingStep('Loading your profile...', 'Checking your account role.', 70);
=======
      // Credentials accepted: show the full-screen loader for every role
      showLoader('Signing you in…');
      const loaderShownAt = Date.now();

>>>>>>> Stashed changes
      const user = data.user;
      let profile = null;
      try {
        const profileResult = await withTimeout(
          supabase
            .from('profiles')
            .select('role')
            .eq('id', user.id)
            .single(),
          8000,
          'Profile lookup timed out.'
        );
        profile = profileResult.data;
      } catch (profileError) {
        console.warn('Could not load profile role; using account metadata:', profileError);
      }

      const role = (profile?.role || user.user_metadata?.role || 'donor').toLowerCase();
      setLoaderText(LOADER_MESSAGES[role] || LOADER_MESSAGES.donor);

<<<<<<< Updated upstream
      setLoadingStep('Preparing your dashboard...', 'Almost there.', 90);
      await wait(900);
      setLoadingStep('Opening your dashboard...', 'Redirecting now.', 100);
      await wait(250);

=======
      // Keep the loader on screen for at least MIN_LOADER_MS
      const wait = Math.max(0, MIN_LOADER_MS - (Date.now() - loaderShownAt));
      await new Promise((resolve) => setTimeout(resolve, wait));

      redirecting = true;
>>>>>>> Stashed changes
      if (role === 'admin') {
        window.location.href = '../admin/dashboard/index.html';
      } else if (role === 'staff') {
        window.location.href = '../staff/dashboard/index.html';
      } else {
        window.location.href = '../donor/dashboard/index.html';
      }
<<<<<<< Updated upstream
    } catch (error) {
      console.error('Unable to complete sign in:', error);
      hideLoading();
      showToast('Unable to sign in right now. Please try again.', 'error');
      signInInProgress = false;
=======
    } catch (err) {
      console.error('Login error:', err);
      hideLoader();
      showToast('Something went wrong while signing in. Please try again.', 'error');
>>>>>>> Stashed changes
    } finally {
      // Leave the button locked while the page is redirecting
      if (submitBtn && !redirecting) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHtml;
      }
    }
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      hideLoading();
      signInInProgress = false;
      const submitBtn = loginForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = false;
    }
  });
});