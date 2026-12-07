// js/donorProfile.js - Live Donor Profile CRUD + Avatar Upload + 5-Tier Milestone Badge
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';
import { getDonorMilestone } from './donorBadge.js';
import {
  checkPasswordRules,
  isPasswordCompliant,
  wirePasswordRuleFeedback
} from './passwordRules.js';

const VALID_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const AVATAR_BUCKET = 'avatars';
const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

function normalizeBloodType(raw) {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (!cleaned || cleaned === 'UNKNOWN' || cleaned === 'UNSURE' || cleaned === '-') {
    return '';
  }
  return VALID_BLOOD_TYPES.includes(cleaned) ? cleaned : '';
}

function calculateAge(dobStr) {
  if (!dobStr) return null;
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return null;
  const diff = Date.now() - dob.getTime();
  return Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
}

function getStoragePathFromUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const marker = `/storage/v1/object/public/${AVATAR_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
}

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Verify active donor session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = '../../login/index.html';
    return;
  }

  const passwordModal = document.getElementById('changePasswordModal');
  const passwordForm = document.getElementById('changePasswordForm');
  const newPasswordInput = document.getElementById('newPassword');
  const confirmPasswordInput = document.getElementById('confirmPassword');
  const updatePasswordButton = document.getElementById('updatePasswordBtn');
  const refreshPasswordRuleFeedback = wirePasswordRuleFeedback(
    newPasswordInput,
    document.getElementById('changePasswordRules')
  );

  document.getElementById('btnChangePassword')?.addEventListener('click', () => {
    passwordForm?.reset();
    refreshPasswordRuleFeedback?.();
    if (passwordModal) passwordModal.style.display = 'flex';
    newPasswordInput?.focus();
  });

  const closePasswordModal = () => {
    passwordForm?.reset();
    refreshPasswordRuleFeedback?.();
    if (passwordModal) passwordModal.style.display = 'none';
  };
  document.getElementById('closePasswordModal')?.addEventListener('click', closePasswordModal);
  document.getElementById('cancelPasswordModal')?.addEventListener('click', closePasswordModal);

  passwordForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = newPasswordInput?.value || '';
    const confirmation = confirmPasswordInput?.value || '';

    if (!password || !confirmation) {
      showToast('Enter and confirm your new password.', 'error');
      return;
    }

    const rules = checkPasswordRules(password);
    if (!isPasswordCompliant(password)) {
      if (!rules.hasMinLength) {
        showToast('Password must be at least 8 characters long.', 'error');
      } else if (!rules.hasUppercase) {
        showToast('Password must include at least 1 uppercase letter (A-Z).', 'error');
      } else {
        showToast('Password must include at least 1 number (0-9) and 1 symbol (e.g., !@#$%).', 'error');
      }
      return;
    }

    if (password !== confirmation) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    if (updatePasswordButton) updatePasswordButton.disabled = true;
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;

      closePasswordModal();
      showToast('Your password has been updated.', 'success');
    } catch (error) {
      console.error('Password update failed:', error);
      showToast(`Failed to update password: ${error.message || 'Please try again.'}`, 'error');
    } finally {
      if (updatePasswordButton) updatePasswordButton.disabled = false;
    }
  });

  // 2. Fetch profile row & completed donation count in parallel
  const [{ data: profile, error: profileErr }, { data: records }] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    supabase.from('donation_records').select('id, status, preferred_date').eq('donor_id', user.id)
  ]);

  if (profileErr && profileErr.code !== 'PGRST116') {
    console.error('Error loading profile:', profileErr);
    showToast('Could not load profile details: ' + profileErr.message, 'error');
  }

  const completedDonations = (records || []).filter((r) =>
    ['completed', 'approved'].includes((r.status || '').trim().toLowerCase())
  );
  const milestone = getDonorMilestone(completedDonations.length);

  // 3. Extract donor info (never default blood type to O+)
  const meta = user.user_metadata || {};
  let fullName = profile?.full_name || meta.full_name || user.email?.split('@')[0] || 'Verified Donor';
  let contactNumber = profile?.contact_number || meta.phone || 'Not provided';
  let address = profile?.address || meta.address || 'Not provided';
  let dob = profile?.dob || meta.dob || '';
  let sex = profile?.sex || profile?.biological_sex || meta.sex || 'Not specified';
  const weight = profile?.weight ? `${profile.weight} kg` : '≥ 50 kg Verified';
  const shortId = `D-${user.id.slice(0, 5).toUpperCase()}`;
  let bloodType = normalizeBloodType(
    profile?.blood_group || profile?.blood_type || meta.blood_group || meta.blood_type || ''
  );
  let avatarUrl = profile?.avatar_url || profile?.photo_url || meta.avatar_url || '';

  const setText = (selector, value) => {
    document.querySelectorAll(selector).forEach((el) => {
      if (value !== undefined && value !== null) el.textContent = value;
    });
  };

  function applyAvatar(url) {
    const previewEl = document.getElementById('editProfilePhotoPreview');
    const fallbackSrc =
      previewEl?.dataset.fallbackSrc ||
      document.querySelector('[data-donor-avatar]')?.dataset.fallbackSrc ||
      '../../assets/donor-avatar.svg';

    const resolvedSrc = url && url.trim() ? url.trim() : fallbackSrc;

    document.querySelectorAll('[data-donor-avatar]').forEach((img) => {
      img.onerror = () => {
        img.onerror = null;
        img.src = img.dataset.fallbackSrc || fallbackSrc;
      };
      img.src = resolvedSrc;
    });

    if (previewEl) {
      previewEl.onerror = () => {
        previewEl.onerror = null;
        previewEl.src = previewEl.dataset.fallbackSrc || fallbackSrc;
      };
      previewEl.src = resolvedSrc;
    }
  }

  function renderProfileFields() {
    const age = calculateAge(dob);
    const dobDisplay = dob
      ? `${new Date(`${dob}T00:00:00`).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })}${age !== null ? ` (${age} yrs)` : ''}`
      : 'Not provided';

    setText('#nav-donor-name, .user-pill .user-name, #profileDisplayName, #profHeaderName', fullName);
    setText('#profHeaderId', `#${shortId}`);
    setText('#profileDisplayEmail', user.email || '-');
    setText('#profileDonationCount', `${completedDonations.length}`);

    setText('#nav-blood-type, .user-pill .user-type', bloodType ? `Blood Type ${bloodType}` : 'Blood Type -');
    setText(
      '#profHeaderBlood',
      bloodType ? `${bloodType} · Rh ${bloodType.includes('-') ? 'Negative' : 'Positive'}` : 'Blood Type -'
    );
    setText('#dcCardBlood', bloodType || '-');
    setText('#dcCardRh', bloodType ? (bloodType.includes('-') ? 'RH-' : 'RH+') : 'UNVERIFIED');

    setText('#profLegalName', fullName);
    setText('#profDobAge', dobDisplay);
    setText('#profGenderWeight', `${sex} · ${weight}`);
    setText('#profEmail', user.email || '-');
    setText('#profDonorId', `PH-ISBT-${shortId}`);

    const profPhone = document.getElementById('profPhone');
    if (profPhone) {
      profPhone.innerHTML = `<img class="ico" src="../../assets/Icon%20Calll.png" alt="">${contactNumber}`;
    }

    const profAddress = document.getElementById('profAddress');
    if (profAddress) {
      profAddress.innerHTML = `<img class="ico" src="../../assets/Icon%20Location.png" alt="">${address}`;
    }

    setText('#dcCardName', fullName.toUpperCase());
    setText('#dcCardId', `ID: ${shortId}`);
    applyAvatar(avatarUrl);
  }

  renderProfileFields();

  // Populate form inputs if present
  const nameInput =
    document.getElementById('fullName') ||
    document.getElementById('profileFullName') ||
    document.getElementById('editFullName');
  const emailInput = document.getElementById('email') || document.getElementById('profileEmail');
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
  const dobInput = document.getElementById('editDob');
  const sexInput = document.getElementById('editSex');
  const photoInput = document.getElementById('editProfilePhotoInput');
  const removePhotoBtn = document.getElementById('removeProfilePhoto');

  let pendingPhotoFile = null;
  let pendingPhotoRemoval = false;
  let localPreviewObjectUrl = null;

  function clearLocalPreviewUrl() {
    if (localPreviewObjectUrl) {
      URL.revokeObjectURL(localPreviewObjectUrl);
      localPreviewObjectUrl = null;
    }
  }

  function syncFormValues() {
    clearLocalPreviewUrl();
    pendingPhotoFile = null;
    pendingPhotoRemoval = false;
    if (photoInput) photoInput.value = '';

    if (nameInput) nameInput.value = fullName !== 'Verified Donor' ? fullName : '';
    if (emailInput) {
      emailInput.value = user.email || '';
      emailInput.readOnly = true;
    }
    if (contactInput) contactInput.value = contactNumber !== 'Not provided' ? contactNumber : '';
    if (addressInput) addressInput.value = address !== 'Not provided' ? address : '';
    if (bloodSelect) bloodSelect.value = bloodType;
    if (dobInput && dob) dobInput.value = dob;
    if (sexInput && (sex === 'Male' || sex === 'Female')) sexInput.value = sex;

    const previewEl = document.getElementById('editProfilePhotoPreview');
    const fallbackSrc = previewEl?.dataset.fallbackSrc || '../../assets/donor-avatar.svg';
    if (previewEl) {
      previewEl.src = avatarUrl || fallbackSrc;
    }
  }

  syncFormValues();

  photoInput?.addEventListener('change', () => {
    const file = photoInput.files?.[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Please select a JPG, PNG, or WebP image.', 'error');
      photoInput.value = '';
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      showToast('Profile photo must be 10 MB or smaller.', 'error');
      photoInput.value = '';
      return;
    }

    clearLocalPreviewUrl();
    localPreviewObjectUrl = URL.createObjectURL(file);
    pendingPhotoFile = file;
    pendingPhotoRemoval = false;

    const previewEl = document.getElementById('editProfilePhotoPreview');
    if (previewEl) previewEl.src = localPreviewObjectUrl;
  });

  removePhotoBtn?.addEventListener('click', () => {
    clearLocalPreviewUrl();
    pendingPhotoFile = null;
    pendingPhotoRemoval = true;
    if (photoInput) photoInput.value = '';

    const previewEl = document.getElementById('editProfilePhotoPreview');
    const fallbackSrc = previewEl?.dataset.fallbackSrc || '../../assets/donor-avatar.svg';
    if (previewEl) previewEl.src = fallbackSrc;
  });

  // Wire Edit Profile Modal open/close
  const editProfileBtn = document.getElementById('editProfileBtn');
  const editProfileModal = document.getElementById('editProfileModal');
  const closeProfileModal = document.getElementById('closeProfileModal');
  const cancelProfileModal = document.getElementById('cancelProfileModal');

  function openEditModal() {
    syncFormValues();
    if (editProfileModal) editProfileModal.style.display = 'flex';
  }

  function closeEditModal() {
    clearLocalPreviewUrl();
    if (editProfileModal) editProfileModal.style.display = 'none';
  }

  editProfileBtn?.addEventListener('click', openEditModal);
  closeProfileModal?.addEventListener('click', closeEditModal);
  cancelProfileModal?.addEventListener('click', closeEditModal);
  editProfileModal?.addEventListener('click', (e) => {
    if (e.target === editProfileModal) closeEditModal();
  });

  // 4. Render the 5-Tier Donor Milestone Badge
  const badgeContainer =
    document.getElementById('donorMilestoneBadge') ||
    document.getElementById('milestoneCard') ||
    document.querySelector('.milestone-badge, .donor-tier-box');

  if (badgeContainer && milestone) {
    badgeContainer.innerHTML = `
      <div class="donor-milestone-card" style="--milestone-accent:${milestone.accentColor || '#DC2626'};--milestone-bg:${milestone.bgColor || '#FEE2E2'};--milestone-border:${milestone.borderColor || '#FECACA'};">
        <span class="donor-milestone-icon material-symbols-outlined">${milestone.icon || 'military_tech'}</span>
        <div class="donor-milestone-content">
          <div class="donor-milestone-label">Donor Milestone Tier &bull; ${completedDonations.length} Completed</div>
          <div class="donor-milestone-title">${milestone.title || milestone.tier}</div>
        </div>
      </div>
    `;
  }

  // 5. Save Updated Details & Avatar Back to Supabase Storage + public.profiles
  const profileForm = document.getElementById('profileForm');
  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const updatedName = nameInput?.value.trim() || '';
    const updatedContact = contactInput?.value.trim() || '';
    const updatedAddress = addressInput?.value.trim() || '';
    const updatedBlood = normalizeBloodType(bloodSelect?.value || '');
    const updatedDob = dobInput?.value || '';
    const updatedSex = sexInput?.value || '';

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

    let nextAvatarUrl = avatarUrl;

    try {
      if (pendingPhotoFile) {
        const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
        const fileExt = extMap[pendingPhotoFile.type] || pendingPhotoFile.name.split('.').pop()?.toLowerCase() || 'jpg';
        const filePath = `${user.id}/avatar.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .upload(filePath, pendingPhotoFile, {
            upsert: true,
            contentType: pendingPhotoFile.type
          });

        if (uploadError) {
          throw new Error('Photo upload failed: ' + uploadError.message);
        }

        const { data: publicUrlData } = supabase.storage
          .from(AVATAR_BUCKET)
          .getPublicUrl(filePath);

        nextAvatarUrl = `${publicUrlData.publicUrl}?t=${Date.now()}`;
      } else if (pendingPhotoRemoval) {
        const existingPath = getStoragePathFromUrl(avatarUrl);
        if (existingPath) {
          await supabase.storage.from(AVATAR_BUCKET).remove([existingPath]);
        }
        nextAvatarUrl = '';
      }

      const { error: upsertError } = await supabase.from('profiles').upsert({
        id: user.id,
        full_name: updatedName,
        role: 'donor',
        contact_number: updatedContact || null,
        address: updatedAddress || null,
        blood_group: updatedBlood || null,
        avatar_url: nextAvatarUrl || null,
        ...(updatedDob ? { dob: updatedDob } : {}),
        ...(updatedSex ? { sex: updatedSex } : {})
      });

      if (upsertError) {
        throw new Error('Failed to save profile: ' + upsertError.message);
      }

      fullName = updatedName;
      contactNumber = updatedContact || 'Not provided';
      address = updatedAddress || 'Not provided';
      bloodType = updatedBlood;
      if (updatedDob) dob = updatedDob;
      if (updatedSex) sex = updatedSex;
      avatarUrl = nextAvatarUrl;
      pendingPhotoFile = null;
      pendingPhotoRemoval = false;

      renderProfileFields();
      closeEditModal();
      showToast('Your donor profile has been updated!', 'success', 'Profile Saved');
    } catch (err) {
      console.error('Profile save error:', err);
      showToast(err.message || 'Failed to save profile.', 'error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        if (originalBtnText) saveBtn.innerHTML = originalBtnText;
      }
    }
  });

  // 6. Wire Logout
  const logoutBtn = document.querySelector('.sidebar-bottom .logout, #logoutBtn');
  logoutBtn?.addEventListener('click', async (e) => {
    e.preventDefault();
    await supabase.auth.signOut();
    window.location.href = '../../login/index.html';
  });
});