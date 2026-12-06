const body = document.body;
const menuBtn = document.getElementById('menuBtn');

function setSidebar(open) {
  body.classList.toggle('sidebar-open', open);
  if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
}

if (menuBtn) {
  menuBtn.addEventListener('click', () => setSidebar(!body.classList.contains('sidebar-open')));
}
document.getElementById('sidebarClose')?.addEventListener('click', () => setSidebar(false));
document.getElementById('overlay')?.addEventListener('click', () => setSidebar(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setSidebar(false);
});

// Keep Card 1 ("No results yet") and Card 2 ("Select your blood group...") clear of default O+
function syncBloodTypeState(rawBloodType = '') {
  const cleaned = String(rawBloodType || '').trim();
  const validTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const hasVerifiedBloodType = validTypes.includes(cleaned);

  const rhLabel = document.getElementById('summary-rh-label');
  const bloodBadge = document.getElementById('summary-blood-type');
  const bloodSelect = document.getElementById('bloodGroup');
  const bloodHint = document.getElementById('bloodGroupHint');

  if (hasVerifiedBloodType) {
    if (rhLabel) rhLabel.textContent = cleaned.endsWith('+') ? 'Rh Positive' : 'Rh Negative';
    if (bloodBadge) bloodBadge.textContent = cleaned;
    if (bloodSelect && !bloodSelect.value) bloodSelect.value = cleaned;
  } else {
    if (rhLabel) rhLabel.textContent = 'No results yet';
    if (bloodBadge) bloodBadge.textContent = '—';
    if (bloodSelect && bloodSelect.value === 'O+') bloodSelect.value = '';
  }

  if (bloodSelect && bloodHint) {
    const updateHint = () => {
      if (bloodSelect.value === 'Unknown') {
        bloodHint.textContent = 'No problem—clinical staff will check and record your blood type during screening.';
      } else {
        bloodHint.textContent = 'Crossmatched automatically against verified donor record, or recorded by clinical staff if unsure.';
      }
    };
    bloodSelect.addEventListener('change', updateHint);
    updateHint();
  }
}

// Fill selected drive and available slots from URL query params
(function initDriveFromQuery() {
  const q = new URLSearchParams(location.search);
  const el = (id) => document.getElementById(id);
  const submitBtn = el('submit-donation-btn');
  const driveId = q.get('drive');
  const date = q.get('date') || '';
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const driveHours = q.get('time') || '';
  const slotSelect = el('slotTime');
  const slotHint = el('driveHoursHint');
  const configuredSlots = (q.get('slots') || '')
    .split(',')
    .map(slot => slot.trim())
    .filter(Boolean);

  function parseTimeMinutes(value) {
    const match = String(value || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
    if (!match) return null;
    let hour = Number(match[1]);
    const minute = Number(match[2] || 0);
    const meridiem = (match[3] || '').toUpperCase();
    if (minute > 59) return null;
    if (meridiem) {
      if (hour < 1 || hour > 12) return null;
      hour = (hour % 12) + (meridiem === 'PM' ? 12 : 0);
    } else if (hour > 23) {
      return null;
    }
    return hour * 60 + minute;
  }

  let driveStart = parseTimeMinutes(q.get('start'));
  let driveEnd = parseTimeMinutes(q.get('end'));
  if (driveStart === null || driveEnd === null) {
    const hoursRange = driveHours.match(/^\s*(.+?)\s*(?:-|–|—|to)\s*(.+?)\s*$/i);
    if (hoursRange) {
      if (driveStart === null) driveStart = parseTimeMinutes(hoursRange[1]);
      if (driveEnd === null) driveEnd = parseTimeMinutes(hoursRange[2]);
    }
  }

  const hasDriveHours = driveStart !== null && driveEnd !== null && driveEnd > driveStart;
  const availableSlots = configuredSlots.length
    ? configuredSlots.filter(slot => {
        const slotRange = slot.match(/^\s*(.+?)\s*(?:-|–|—|to)\s*(.+?)\s*$/i);
        if (!hasDriveHours || !slotRange) return true;
        const slotStart = parseTimeMinutes(slotRange[1]);
        const slotEnd = parseTimeMinutes(slotRange[2]);
        return slotStart === null || slotEnd === null || (slotStart >= driveStart && slotEnd <= driveEnd && slotEnd > slotStart);
      })
    : (driveHours ? [driveHours] : []);

  if (slotSelect) {
    slotSelect.innerHTML = '<option value="">Select an available slot...</option>';
    availableSlots.forEach(slot => {
      const option = document.createElement('option');
      option.value = slot;
      option.textContent = slot;
      slotSelect.appendChild(option);
    });
    slotSelect.disabled = availableSlots.length === 0;
  }

  if (slotHint) {
    slotHint.textContent = configuredSlots.length && !availableSlots.length
      ? 'No configured slots fit within the drive hours. Please contact the facility.'
      : configuredSlots.length
        ? `Drive hours: ${driveHours || 'Set by the selected drive'}. Choose an available slot.`
        : driveHours
          ? `No specific slots were set. Select the drive window: ${driveHours}.`
          : 'No appointment time is available for this drive.';
  }

  function showEmpty(title, text) {
    if (el('drive-empty')) el('drive-empty').hidden = false;
    if (el('drive-picked')) el('drive-picked').hidden = true;
    if (title && el('drive-empty-title')) el('drive-empty-title').textContent = title;
    if (text && el('drive-empty-text')) el('drive-empty-text').textContent = text;
    if (submitBtn) submitBtn.disabled = true;
  }

  if (!driveId) {
    showEmpty();
    return;
  }

  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (validDate && date < today) {
    showEmpty('This donation drive has already passed', 'Please go back and choose a drive that is still open.');
    return;
  }

  if (el('drive')) el('drive').value = driveId;
  if (el('facility')) el('facility').value = q.get('facility') || '';
  if (el('facility-preview-name')) el('facility-preview-name').textContent = q.get('name') || 'Donation Drive';
  if (el('facility-preview-address')) el('facility-preview-address').textContent = q.get('venue') || '';
  if (el('drive-host-label')) el('drive-host-label').textContent = q.get('host') || '';

  if (validDate) {
    if (el('prefDate')) el('prefDate').value = date;
    if (el('drive-date-label')) {
      el('drive-date-label').textContent = new Date(date + 'T00:00:00')
        .toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }) + (q.get('time') ? ` · ${q.get('time')}` : '');
    }
  }

  if (el('drive-picked')) el('drive-picked').hidden = false;
  if (el('drive-empty')) el('drive-empty').hidden = true;
})();

document.addEventListener('DOMContentLoaded', () => {
  try {
    const sessionUser = JSON.parse(localStorage.getItem('lifeline_user') || '{}');
    const savedBlood = sessionUser?.user_metadata?.blood_type || sessionUser?.blood_type || '';
    syncBloodTypeState(savedBlood);
  } catch (e) {
    syncBloodTypeState('');
  }
});