// js/login.js — Unified Donor, Staff & Admin Login + Password Eye Toggle
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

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

document.addEventListener('DOMContentLoaded', () => {
  wirePasswordVisibilityToggles();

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

      setLoadingStep('Welcome back!', 'Securing your session.', 45);
      await wait(250);
      setLoadingStep('Loading your profile...', 'Checking your account role.', 70);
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
      showToast('Signed in successfully! Redirecting...', 'success');

      setLoadingStep('Preparing your dashboard...', 'Almost there.', 90);
      await wait(900);
      setLoadingStep('Opening your dashboard...', 'Redirecting now.', 100);
      await wait(250);

      if (role === 'admin') {
        window.location.href = '../admin/dashboard/index.html';
      } else if (role === 'staff') {
        window.location.href = '../staff/dashboard/index.html';
      } else {
        window.location.href = '../donor/dashboard/index.html';
      }
    } catch (error) {
      console.error('Unable to complete sign in:', error);
      hideLoading();
      showToast('Unable to sign in right now. Please try again.', 'error');
      signInInProgress = false;
    } finally {
      if (submitBtn) {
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