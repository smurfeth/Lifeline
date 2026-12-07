// js/registerStaff.js
// Clinical Staff Registration (1 Staff Per Hospital + Password Guidelines + Eye Toggle + EmailJS Verification)
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

const EMAILJS_PUBLIC_KEY = 'FIcsnHNaV5za5PTKt';
const EMAILJS_SERVICE_ID = 'service_ptlq86i';
// Replace with your dedicated Staff EmailJS template ID if created
const EMAILJS_STAFF_TEMPLATE_ID = 'template_4dttrr4';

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
        const txt = (el.textContent || '').trim().toLowerCase();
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

      const iconEl = toggleBtn.tagName === 'I' ? toggleBtn : toggleBtn.querySelector('i');
      if (iconEl) {
        iconEl.classList.toggle('fa-eye', !isHidden);
        iconEl.classList.toggle('fa-eye-slash', isHidden);
      }

      toggleBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    });
  });
}

function readFileAsDataUrl(file) {
  return new Promise((resolve) => {
    if (!file || !file.type.startsWith('image/')) {
      resolve('');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target?.result || '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  wirePasswordVisibilityToggles();

  if (window.emailjs) {
    emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
  }

  // Locate the hospital <select>
  const hospitalSelect =
    document.getElementById('facility') ||
    document.getElementById('hospitalSelect') ||
    document.getElementById('affiliatedHospital') ||
    Array.from(document.querySelectorAll('select')).find((s) => {
      const html = s.innerHTML.toLowerCase();
      const name = (s.name || s.id || '').toLowerCase();
      return (
        html.includes('available facilities') ||
        html.includes('healthcare institution') ||
        name.includes('hospital') ||
        name.includes('facility')
      );
    });

  // 1. Load only hospitals that do not yet have an assigned staff account
  async function loadAvailableHospitals() {
    if (!hospitalSelect) {
      console.warn('Hospital <select> element not found in create-account-staff/index.html');
      return;
    }

    const { data: hospitals, error } = await supabase
      .from('hospitals')
      .select('id, name, location')
      .order('name');

    if (error) {
      console.error('Failed to load hospitals:', error);
      hospitalSelect.innerHTML = `<option value="">Error loading hospitals (${error.message})</option>`;
      showToast('Could not load hospitals: ' + error.message, 'error');
      return;
    }

    let takenSet = new Set();
    try {
      const { data: takenIds } = await supabase.rpc('get_taken_hospital_ids');
      if (Array.isArray(takenIds)) {
        takenSet = new Set(takenIds);
      }
    } catch (rpcErr) {
      console.warn('get_taken_hospital_ids RPC skipped:', rpcErr);
    }

    const available = (hospitals || []).filter((h) => !takenSet.has(h.id));
    if (available.length === 0) {
      hospitalSelect.innerHTML = `<option value="">All hospitals already have an assigned staff account</option>`;
      hospitalSelect.disabled = true;
      return;
    }

    hospitalSelect.disabled = false;
    hospitalSelect.innerHTML =
      `<option value="" disabled selected>Select affiliated blood bank or hospital</option>` +
      available
        .map(
          (h) =>
            `<option value="${h.id}" data-hospital-name="${h.name}">${h.name}${h.location ? ` (${h.location})` : ''}</option>`
        )
        .join('');
  }

  await loadAvailableHospitals();

  // 2. Wire Staff Registration Form Submission & Password Guideline Pills
  const form = document.querySelector('form');
  if (!form) return;

  const passwordInputs = form.querySelectorAll('input[type="password"]');
  const primaryPwdInput = passwordInputs[0];
  const securitySection = primaryPwdInput?.closest('section, .form-section, fieldset, div')?.parentElement;
  const rulePills = securitySection
    ? Array.from(securitySection.querySelectorAll('span, div, li')).filter((el) => {
        const txt = (el.textContent || '').trim().toLowerCase();
        return (
          el.children.length === 0 &&
          (txt.includes('8+ characters') ||
            txt.includes('1 uppercase letter') ||
            txt.includes('1 number & symbol'))
        );
      })
    : [];

  primaryPwdInput?.addEventListener('input', () => {
    const pwd = primaryPwdInput.value || '';
    const rules = checkPasswordRules(pwd);

    rulePills.forEach((pill) => {
      const txt = (pill.textContent || '').trim().toLowerCase();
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

    const fullName = (
      document.getElementById('fullName')?.value ||
      form.querySelector('input[placeholder*="Maria Clara"], input[name="fullName"]')?.value ||
      ''
    ).trim();
    const professionalRole = (document.getElementById('role')?.value || '').trim();
    const facilityCode = (document.getElementById('facilityId')?.value || '').trim();
    const prcNo = (document.getElementById('prcNo')?.value || '').trim();
    const prcExpiry = (document.getElementById('prcExpiry')?.value || '').trim();
    const docInput = document.getElementById('document');
    const docFile = docInput?.files?.[0] || null;
    const termsChecked = document.getElementById('termsCheckbox')?.checked ?? true;
    const email = (
      document.getElementById('email')?.value ||
      form.querySelector('input[type="email"]')?.value ||
      ''
    ).trim();
    const password = passwordInputs[0]?.value || '';
    const confirmPassword = passwordInputs[1]?.value ?? password;
    const selectedHospitalId = hospitalSelect?.value || '';
    const selectedOption = hospitalSelect?.options[hospitalSelect.selectedIndex];
    const selectedHospitalName =
      selectedOption?.getAttribute('data-hospital-name') ||
      selectedOption?.text ||
      'Affiliated Hospital';

    if (!fullName) {
      showToast('Please enter your full legal name.', 'error');
      return;
    }
    if (!professionalRole) {
      showToast('Please select your professional role or position.', 'error');
      return;
    }
    if (!selectedHospitalId) {
      showToast('Please select an available hospital or blood bank.', 'error');
      return;
    }
    if (!facilityCode) {
      showToast('Please enter your Facility ID / DOH Accreditation No.', 'error');
      return;
    }
    if (!email) {
      showToast('Please enter your official institutional email.', 'error');
      return;
    }
    if (!prcNo) {
      showToast('Please enter your PRC License Number.', 'error');
      return;
    }
    if (!prcExpiry) {
      showToast('Please select your PRC ID Expiration Date.', 'error');
      return;
    }
    if (!docFile) {
      showToast('Please attach your PRC License or Hospital Employee ID.', 'error');
      return;
    }
    if (docFile.size > 10 * 1024 * 1024) {
      showToast('Uploaded document must be smaller than 10MB.', 'error');
      return;
    }
    if (password !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    const { hasMinLength, hasUppercase, hasNumberAndSymbol } = checkPasswordRules(password);
    if (!hasMinLength) {
      showToast('Password must be at least 8 characters long.', 'error');
      return;
    }
    if (!hasUppercase) {
      showToast('Password must include at least 1 uppercase letter (A-Z).', 'error');
      return;
    }
    if (!hasNumberAndSymbol) {
      showToast('Password must include at least 1 number (0-9) and 1 symbol (e.g., !@#$%).', 'error');
      return;
    }
    if (!termsChecked) {
      showToast('Please agree to the Lifeline Staff Terms and Conditions.', 'error');
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    const originalBtnHtml = submitBtn?.innerHTML;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating Staff Account...';
    }

    try {
      const credentialDataUrl =
        window.uploadedStaffCredentialDataUrl || (await readFileAsDataUrl(docFile));

      // A. Create Supabase Auth user with full staff metadata
      const { data: authData, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            role: 'staff',
            professional_role: professionalRole,
            role_title: professionalRole,
            hospital_id: selectedHospitalId,
            facility_name: selectedHospitalName,
            facility_code: facilityCode,
            prc_number: prcNo,
            prc_expiry: prcExpiry
          }
        }
      });

      if (signUpError) {
        showToast(signUpError.message, 'error');
        return;
      }

      // B. Upsert complete staff row into public.profiles with status 'Pending'
      if (authData?.user) {
        const { error: profileError } = await supabase.from('profiles').upsert({
          id: authData.user.id,
          full_name: fullName,
          email,
          role: 'staff',
          professional_role: professionalRole,
          role_title: professionalRole,
          hospital_id: selectedHospitalId,
          facility_name: selectedHospitalName,
          facility_code: facilityCode,
          prc_number: prcNo,
          prc_license: prcNo,
          prc_expiry: prcExpiry,
          document_url: credentialDataUrl || null,
          status: 'Pending',
          approval_status: 'Pending'
        });

        if (profileError) {
          console.warn('Profile upsert notice:', profileError);
          if (profileError.code === '23505') {
            showToast('This hospital already has an assigned staff account.', 'error');
            return;
          }
        }
      }

      // C. Generate 6-digit verification code & send via EmailJS
      const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
      sessionStorage.setItem('pending_verification_email', email);
      sessionStorage.setItem('pending_verification_name', fullName);
      sessionStorage.setItem('pending_verification_blood', `${professionalRole} — ${selectedHospitalName}`);
      sessionStorage.setItem('pending_verification_code', verificationCode);

      if (window.emailjs) {
        try {
          await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_STAFF_TEMPLATE_ID, {
            to_name: fullName,
            to_email: email,
            donor_name: fullName,
            donor_email: email,
            staff_role: professionalRole,
            facility_name: selectedHospitalName,
            prc_number: prcNo,
            blood_type: `Clinical Staff (${professionalRole}) — ${selectedHospitalName} · PRC #${prcNo}`,
            registration_summary: `Thank you for registering as Clinical Staff with Lifeline!\nPosition: ${professionalRole}\nAffiliated Facility: ${selectedHospitalName}\nPRC License No.: ${prcNo}\nStatus: Pending Administrator Credential Review`,
            verification_code: verificationCode
          });
        } catch (mailErr) {
          console.warn('EmailJS warning during staff signup:', mailErr);
        }
      }

      showToast('Staff account created! Redirecting to email verification...', 'success');
      setTimeout(() => {
        window.location.href = '../verification-code/index.html';
      }, 1000);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
    }
  });
});
```[cite: 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118]