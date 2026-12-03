// js/donorProfile.js — Live Donor Profile CRUD + 5-Tier Milestone Badge
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';
import { getDonorMilestone } from './donorBadge.js';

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

  // 3. Populate Top Navbar, Header Summary & Form Fields
  const fullName = profile?.full_name || user.user_metadata?.full_name || 'Verified Donor';
  const contactNumber = profile?.contact_number || user.user_metadata?.phone || '';
  const address = profile?.address || user.user_metadata?.address || '';
  const bloodType = profile?.blood_type || user.user_metadata?.blood_type || 'unknown';

  const setText = (selector, value) => {
    document.querySelectorAll(selector).forEach((el) => {
      if (value !== undefined && value !== null) el.textContent = value;
    });
  };

  setText('#nav-donor-name, .user-pill .user-name, #profileDisplayName', fullName);
  setText(
    '#nav-blood-type, .user-pill .user-type',
    `Blood Type ${bloodType && bloodType !== 'unknown' ? bloodType : '—'}`
  );
  setText('#profileDisplayEmail', user.email);
  setText('#profileDonationCount', `${completedDonations.length}`);

  // Populate form inputs (supports common IDs in profile/index.html)
  const nameInput = document.getElementById('fullName') || document.getElementById('profileFullName');
  const emailInput = document.getElementById('email') || document.getElementById('profileEmail');
  const contactInput =
    document.getElementById('contactNumber') ||
    document.getElementById('mobile') ||
    document.getElementById('phone');
  const addressInput =
    document.getElementById('address') ||
    document.getElementById('city');
  const bloodSelect =
    document.getElementById('bloodType') ||
    document.getElementById('bloodGroup');

  if (nameInput) nameInput.value = fullName;
  if (emailInput) {
    emailInput.value = user.email || '';
    emailInput.readOnly = true;
  }
  if (contactInput) contactInput.value = contactNumber;
  if (addressInput) addressInput.value = address;
  if (bloodSelect && bloodType) bloodSelect.value = bloodType;

  // 4. Render the 5-Tier Donor Milestone Badge
  const badgeContainer =
    document.getElementById('donorMilestoneBadge') ||
    document.getElementById('milestoneCard') ||
    document.querySelector('.milestone-badge, .donor-tier-box');

  if (badgeContainer) {
    badgeContainer.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:12px;background:${milestone.bg || '#FFF1F2'};border:1px solid ${milestone.border || '#FECDD3'};">
        <span class="material-symbols-outlined" style="font-size:28px;color:${milestone.color || '#BE123C'};">
          ${milestone.icon || 'military_tech'}
        </span>
        <div>
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#64748B;">
            Donor Milestone Tier &bull; ${completedDonations.length} Completed
          </div>
          <div style="font-size:15px;font-weight:700;color:${milestone.color || '#881337'};">
            ${milestone.title || milestone.tier || 'First-Time Lifesaver'}
          </div>
          ${milestone.nextText ? `<div style="font-size:12px;color:#475569;margin-top:2px;">${milestone.nextText}</div>` : ''}
        </div>
      </div>
    `;
  }

  // 5. Save Updated Details Back to public.profiles
  const profileForm = document.getElementById('editProfileModal')
    ? null
    : document.getElementById('profileForm');

  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const updatedName = nameInput?.value.trim() || '';
    const updatedContact = contactInput?.value.trim() || '';
    const updatedAddress = addressInput?.value.trim() || '';
    const updatedBlood = bloodSelect?.value || bloodType;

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
      blood_type: updatedBlood !== 'unknown' ? updatedBlood : null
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

    // Sync updated name & blood type into top navbar immediately
    setText('#nav-donor-name, .user-pill .user-name, #profileDisplayName', updatedName);
    setText(
      '#nav-blood-type, .user-pill .user-type',
      `Blood Type ${updatedBlood && updatedBlood !== 'unknown' ? updatedBlood : '—'}`
    );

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