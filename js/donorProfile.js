// js/donorProfile.js
// Live Donor Profile CRUD + 5-Tier Milestone Badge
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';
import { getDonorMilestone } from './donorBadge.js';

const VALID_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function normalizeBloodType(raw) {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (!cleaned || cleaned === 'UNKNOWN' || cleaned === 'UNSURE' || cleaned === '—' || cleaned === '-') {
    return '';
  }
  return VALID_BLOOD_TYPES.includes(cleaned) ? cleaned : '';
}

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Verify active donor session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = '../../login/index.html';
    return;
  }

  // 2. Fetch profile row & completed donation count in parallel
  const [{ data: profile, error: profileErr }, { data: records }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single(),
    supabase
      .from('donation_records')
      .select('id, status, preferred_date')
      .eq('donor_id', user.id)
  ]);

  if (profileErr && profileErr.code !== 'PGRST116') {
    console.error('Error loading profile:', profileErr);
    showToast('Could not load profile details: ' + profileErr.message, 'error');
  }

  const completedDonations = (records || []).filter((r) =>
    ['completed', 'approved'].includes((r.status || '').toLowerCase())
  );
  const milestone = getDonorMilestone(completedDonations.length);

  // 3. Populate Top Navbar, Header Summary, Digital Donor Card & Form Fields
  const meta = user.user_metadata || {};
  const fullName = profile?.full_name || meta.full_name || 'Verified Donor';
  const contactNumber = profile?.contact_number || meta.phone || '';
  const address = profile?.address || meta.address || '';
  const bloodType = normalizeBloodType(
    profile?.blood_group || profile?.blood_type || meta.blood_group || meta.blood_type || ''
  );

  const setText = (selector, value) => {
    document.querySelectorAll(selector).forEach((el) => {
      if (value !== undefined && value !== null) el.textContent = value;
    });
  };

  setText('#nav-donor-name, .user-pill .user-name, #profileDisplayName', fullName);
  setText(
    '#nav-blood-type, .user-pill .user-type',
    bloodType ? `Blood Type ${bloodType}` : 'Blood Type —'
  );
  setText('#profHeaderBlood', bloodType ? `${bloodType} · Rh ${bloodType.includes('-') ? 'Negative' : 'Positive'}` : 'Blood Type —');
  setText('#dcCardBlood', bloodType || '—');
  setText('#dcCardRh', bloodType ? (bloodType.includes('-') ? 'RH-' : 'RH+') : 'UNVERIFIED');
  setText('#profileDisplayEmail', user.email);
  setText('#profileDonationCount', `${completedDonations.length}`);

  // Populate form inputs (supports common IDs in profile/index.html)
  const nameInput =
    document.getElementById('fullName') ||
    document.getElementById('profileFullName') ||
    document.getElementById('editFullName');
  const emailInput =
    document.getElementById('email') ||
    document.getElementById('profileEmail');
  const contactInput =
    document.getElementById('contactNumber') ||
    document.getElementById('mobile') ||
    document.getElementById('phone') ||
    document.getElementById('editPhone');
  const addressInput =
    document.getElementById('address') ||
    document.getElementById('city') ||
    document.getElementById('editAddress');
  const bloodSelect =
    document.getElementById('bloodType') ||
    document.getElementById('bloodGroup') ||
    document.getElementById('editBloodGroup');

  if (nameInput) nameInput.value = fullName;
  if (emailInput) {
    emailInput.value = user.email || '';
    emailInput.readOnly = true;
  }
  if (contactInput) contactInput.value = contactNumber;
  if (addressInput) addressInput.value = address;
  if (bloodSelect) bloodSelect.value = bloodType;

  // 4. Render the 5-Tier Donor Milestone Badge
  const badgeContainer =
    document.getElementById('donorMilestoneBadge') ||
    document.getElementById('milestoneCard') ||
    document.querySelector('.milestone-badge, .donor-tier-box');

  if (badgeContainer) {
    badgeContainer.innerHTML = `
      <div class="donor-milestone-card" style="--milestone-accent:${milestone.accentColor || '#DC2626'};--milestone-bg:${milestone.bgColor || '#FEE2E2'};--milestone-border:${milestone.borderColor || '#FECACA'};">
        <span class="donor-milestone-icon material-symbols-outlined">
          ${milestone.icon || 'military_tech'}
        </span>
        <div class="donor-milestone-content">
          <div class="donor-milestone-label">
            Donor Milestone Tier &bull; ${completedDonations.length} Completed
          </div>
          <div class="donor-milestone-title">
            ${milestone.title || milestone.tier}
          </div>
        </div>
      </div>
    `;
  }

  // Login email notification preference
  const loginEmailKey = 'lifeline_login_email_notifications';
  const loginEmailSub = document.getElementById('sub2FA');
  const loginEmailManage = document.getElementById('btnManage2FA');
  const loginEmailModal = document.getElementById('loginEmailModal');
  const loginEmailCheckbox = document.getElementById('loginEmailEnabled');

  const syncLoginEmailPreference = () => {
    const metadataValue = user.user_metadata?.login_email_notifications;
    const enabled = metadataValue === undefined
      ? localStorage.getItem(loginEmailKey) !== 'disabled'
      : metadataValue !== false;

    if (loginEmailSub) {
      loginEmailSub.textContent = enabled
        ? 'Enabled — every login sends an email notification'
        : 'Disabled — login emails are not sent';
    }
    if (loginEmailCheckbox) loginEmailCheckbox.checked = enabled;
  };

  syncLoginEmailPreference();

  loginEmailManage?.addEventListener('click', () => {
    if (loginEmailModal) loginEmailModal.style.display = 'flex';
  });
  document.getElementById('closeLoginEmailModal')?.addEventListener('click', () => {
    if (loginEmailModal) loginEmailModal.style.display = 'none';
  });
  document.getElementById('cancelLoginEmailModal')?.addEventListener('click', () => {
    if (loginEmailModal) loginEmailModal.style.display = 'none';
  });

  document.getElementById('loginEmailForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const enabled = Boolean(loginEmailCheckbox?.checked);
    const submitButton = event.currentTarget.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Saving...';
    }

    const { data, error } = await supabase.auth.updateUser({
      data: { login_email_notifications: enabled }
    });

    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = 'Save Preference';
    }

    if (error) {
      showToast(error.message || 'Could not save notification preference.', 'error');
      return;
    }

    if (data?.user) user.user_metadata = data.user.user_metadata || user.user_metadata;
    localStorage.setItem(loginEmailKey, enabled ? 'enabled' : 'disabled');
    syncLoginEmailPreference();
    if (loginEmailModal) loginEmailModal.style.display = 'none';
    showToast(
      enabled ? 'Login email notifications enabled.' : 'Login email notifications disabled.',
      'success'
    );
  });

  // Account password
  const passwordModal = document.getElementById('changePasswordModal');
  document.getElementById('btnChangePassword')?.addEventListener('click', () => {
    if (passwordModal) passwordModal.style.display = 'flex';
  });

  const closePasswordModal = () => {
    if (passwordModal) passwordModal.style.display = 'none';
  };

  document.getElementById('closePasswordModal')?.addEventListener('click', closePasswordModal);
  document.getElementById('cancelPasswordModal')?.addEventListener('click', closePasswordModal);

  document.getElementById('changePasswordForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const newPassword = document.getElementById('newPassword')?.value || '';
    const confirmPassword = document.getElementById('confirmPassword')?.value || '';

    if (newPassword.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    const submitButton = event.currentTarget.querySelector('button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Updating...';
    }

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = 'Update Password';
    }

    if (error) {
      showToast(error.message || 'Could not update password.', 'error');
      return;
    }

    localStorage.setItem('lifeline_pwd_changed', 'Changed just now');
    const passwordSub = document.getElementById('subPassword');
    if (passwordSub) passwordSub.textContent = 'Password changed successfully';
    event.currentTarget.reset();
    closePasswordModal();
    showToast('Your account password has been updated.', 'success');
  });

  // 5. Save Updated Details Back to public.profiles
  const profileForm = document.getElementById('editProfileModal')
    ? null
    : document.getElementById('profileForm');

  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const updatedName = nameInput?.value.trim() || '';
    const updatedContact = contactInput?.value.trim() || '';
    const updatedAddress = addressInput?.value.trim() || '';
    const updatedBlood = normalizeBloodType(bloodSelect?.value || bloodType);

    if (!updatedName) {
      showToast('Full name is required.', 'error');
      return;
    }

    const saveBtn = profileForm.querySelector('button[type="submit"]');
    const originalBtnText = saveBtn?.innerHTML;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving Changes...';
    }

    const { error: upsertError } = await supabase.from('profiles').upsert({
      id: user.id,
      full_name: updatedName,
      role: 'donor',
      contact_number: updatedContact || null,
      address: updatedAddress || null,
      blood_group: updatedBlood || null
    });

    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = originalBtnText;
    }

    if (upsertError) {
      console.error('Profile save error:', upsertError);
      showToast('Failed to save profile: ' + upsertError.message, 'error');
      return;
    }

    // Sync updated name & blood type into top navbar, header & card immediately
    setText('#nav-donor-name, .user-pill .user-name, #profileDisplayName', updatedName);
    setText(
      '#nav-blood-type, .user-pill .user-type',
      updatedBlood ? `Blood Type ${updatedBlood}` : 'Blood Type —'
    );
    setText(
      '#profHeaderBlood',
      updatedBlood ? `${updatedBlood} · Rh ${updatedBlood.includes('-') ? 'Negative' : 'Positive'}` : 'Blood Type —'
    );
    setText('#dcCardBlood', updatedBlood || '—');
    setText('#dcCardRh', updatedBlood ? (updatedBlood.includes('-') ? 'RH-' : 'RH+') : 'UNVERIFIED');

    showToast('Your donor profile has been updated!', 'success', 'Profile Saved');
  });

  // 6. Wire Logout
  const logoutBtn = document.querySelector('.sidebar-bottom .logout, #logoutBtn');
  logoutBtn?.addEventListener('click', async (e) => {
    e.preventDefault();
    await supabase.auth.signOut();
    window.location.href = '../../login/index.html';
  });
});
```[cite: 133, 140, 144, 152, 167, 168, 169, 170, 171, 172, 173, 174]