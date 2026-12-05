// js/register.js — Voluntary Donor Registration + Password Guidelines + Eye Toggle + EmailJS Verification
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

const EMAILJS_PUBLIC_KEY = 'FIcsnHNaV5za5PTKt';
const EMAILJS_SERVICE_ID = 'service_ptlq86i';
const EMAILJS_TEMPLATE_ID = 'template_4dttrr4';

if (window.emailjs) {
  emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
}

function checkPasswordRules(pwd) {
  return {
    hasMinLength: pwd.length >= 8,
    hasUppercase: /[A-Z]/.test(pwd),
    hasNumberAndSymbol: /\d/.test(pwd) && /[^A-Za-z0-9]/.test(pwd)
  };
}

function wirePasswordVisibilityToggles() {
  document.querySelectorAll('input[type="password"]').forEach((pwdInput) => {
    const wrapper = pwdInput.parentElement;
    if (!wrapper) return;

    const toggleBtn =
      wrapper.querySelector('button, .toggle-password, .eye-btn, [data-toggle-password]') ||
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

  const form = document.getElementById('register-form') || document.querySelector('.form');
  const alertBox = document.getElementById('signUpAlert');

  function showMessage(msg, isError = true) {
    showToast(msg, isError ? 'error' : 'success');
    if (alertBox) {
      alertBox.textContent = msg;
      alertBox.style.display = 'block';
      alertBox.style.background = isError ? '#FFDAD6' : '#D1FAE5';
      alertBox.style.color = isError ? '#BA1A1A' : '#065F46';
      alertBox.style.border = isError ? '1px solid #FFB4AC' : '1px solid #A7F3D0';
    }
  }

  if (!form) return;

  // Live visual feedback for the 3 password requirement pills
  const passwordInput = document.getElementById('password');
  const securitySection = passwordInput?.closest('section, .form-section, fieldset, div')?.parentElement;
  const rulePills = securitySection
    ? Array.from(securitySection.querySelectorAll('span, div, li')).filter((el) => {
        const txt = el.textContent.trim().toLowerCase();
        return (
          el.children.length === 0 &&
          (txt.includes('8+ characters') ||
            txt.includes('1 uppercase letter') ||
            txt.includes('1 number & symbol'))
        );
      })
    : [];

  passwordInput?.addEventListener('input', () => {
    const pwd = passwordInput.value || '';
    const rules = checkPasswordRules(pwd);

    rulePills.forEach((pill) => {
      const txt = pill.textContent.trim().toLowerCase();
      let passed = false;
      if (txt.includes('8+ characters')) passed = rules.hasMinLength;
      if (txt.includes('1 uppercase letter')) passed = rules.hasUppercase;
      if (txt.includes('1 number & symbol')) passed = rules.hasNumberAndSymbol;

      if (!pwd) {
        pill.style.background = '';
        pill.style.color = '';
        pill.style.borderColor = '';
      } else if (passed) {
        pill.style.background = '#D1FAE5';
        pill.style.color = '#065F46';
        pill.style.borderColor = '#6EE7B7';
      } else {
        pill.style.background = '#FEE2E2';
        pill.style.color = '#991B1B';
        pill.style.borderColor = '#FCA5A5';
      }
    });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const fullName = document.getElementById('fullName')?.value.trim() || '';
    const dob = document.getElementById('dob')?.value || '';
    const sex = document.getElementById('sex')?.value || '';
    const formattedSex = sex ? sex.charAt(0).toUpperCase() + sex.slice(1) : 'Male';
    const email = document.getElementById('email')?.value.trim() || '';
    const mobile = document.getElementById('mobile')?.value.trim() || '';
    const city = document.getElementById('city')?.value || '';
    const lastDonationDate = document.getElementById('lastDonationDate')?.value || null;
    const bloodTypeEl = document.querySelector('input[name="bloodType"]:checked');
    const bloodType = bloodTypeEl ? bloodTypeEl.value : 'unknown';
    const password = document.getElementById('password')?.value || '';
    const confirmPassword = document.getElementById('confirmPassword')?.value || '';
    const termsChecked = document.querySelector('input[name="terms"]')?.checked;

    if (!fullName || !email || !password) {
      showMessage('Please fill in all required fields.');
      return;
    }

    if (password !== confirmPassword) {
      showMessage('Passwords do not match. Please re-enter your password.');
      return;
    }

    const { hasMinLength, hasUppercase, hasNumberAndSymbol } = checkPasswordRules(password);

    if (!hasMinLength) {
      showMessage('Password must be at least 8 characters long.');
      return;
    }

    if (!hasUppercase) {
      showMessage('Password must include at least 1 uppercase letter (A–Z).');
      return;
    }

    if (!hasNumberAndSymbol) {
      showMessage('Password must include at least 1 number (0–9) and 1 symbol (e.g., !@#$%).');
      return;
    }

    if (termsChecked === false) {
      showMessage('Please agree to the Lifeline Terms and Conditions.');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      // 1. Register user in Supabase Auth
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            phone: mobile,
            address: city,
            dob: dob || null,
            sex: formattedSex,
            last_donation_date: lastDonationDate,
            role: 'donor',
            blood_type: bloodType !== 'unknown' ? bloodType : null
          }
        }
      });

      if (authError) throw authError;

      // 2. Sync record into public.profiles
      if (authData?.user) {
        await supabase.from('profiles').upsert({
          id: authData.user.id,
          full_name: fullName,
          role: 'donor',
          contact_number: mobile || null,
          address: city || null,
          blood_type: bloodType !== 'unknown' ? bloodType : null
        });
      }

      // 3. Generate random 6-digit OTP code & store for verification-code/index.html
      const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
      sessionStorage.setItem('pending_verification_email', email);
      sessionStorage.setItem('pending_verification_name', fullName);
      sessionStorage.setItem(
        'pending_verification_blood',
        bloodType !== 'unknown' ? bloodType : 'Not specified'
      );
      sessionStorage.setItem('pending_verification_code', verificationCode);

      // 4. Send the 6-digit code via EmailJS
      if (!window.emailjs) {
        throw new Error('EmailJS SDK failed to load. Check create-account-donor/index.html.');
      }

      await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
        donor_name: fullName,
        donor_email: email,
        blood_type: bloodType !== 'unknown' ? bloodType : 'To be determined',
        verification_code: verificationCode
      });

      showMessage('Verification code sent to your email! Redirecting...', false);
      setTimeout(() => {
        window.location.href = '../verification-code/index.html';
      }, 1000);
    } catch (err) {
      console.error('Registration / Email error:', err);
      showMessage(`Error: ${err.text || err.message || String(err)}`);
      if (submitBtn) submitBtn.disabled = false;
    }
  });
});