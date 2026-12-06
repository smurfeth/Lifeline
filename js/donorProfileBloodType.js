const VALID_BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export function normalizeBloodType(value) {
  const cleaned = String(value || '').trim();
  return VALID_BLOOD_TYPES.includes(cleaned) ? cleaned : '';
}

export function applyDonorBloodTypeUI(rawBloodType) {
  const verifiedType = normalizeBloodType(rawBloodType);

  const navBloodEl = document.getElementById('nav-blood-type');
  const headerBadgeEl = document.getElementById('profileBloodBadge');
  const cardBloodEl = document.getElementById('cardBloodType');

  if (verifiedType) {
    const rhText = verifiedType.endsWith('+') ? 'Rh Positive' : 'Rh Negative';
    if (navBloodEl) navBloodEl.textContent = `Blood Type ${verifiedType}`;
    if (headerBadgeEl) headerBadgeEl.textContent = `${verifiedType} · ${rhText}`;
    if (cardBloodEl) cardBloodEl.textContent = verifiedType;
  } else {
    if (navBloodEl) navBloodEl.textContent = 'Blood Type —';
    if (headerBadgeEl) headerBadgeEl.textContent = 'Blood Type: Not yet set';
    if (cardBloodEl) cardBloodEl.textContent = '—';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  try {
    const sessionUser = JSON.parse(localStorage.getItem('lifeline_user') || '{}');
    const savedType = sessionUser?.user_metadata?.blood_type || sessionUser?.blood_type || '';
    applyDonorBloodTypeUI(savedType);
  } catch (e) {
    applyDonorBloodTypeUI('');
  }
});