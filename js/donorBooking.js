// js/donorBooking.js — Live Donor Booking, Facility/Drive Loader & Query Param Pre-fill
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Verify active donor session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = '../../login/index.html';
    return;
  }

  // 2. Fetch donor profile & populate Card 1 + Top Navbar
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  const fullName = profile?.full_name || user.user_metadata?.full_name || 'Verified Donor';
  const bloodType = (profile?.blood_type || user.user_metadata?.blood_type || 'O+').toUpperCase();
  const contact = profile?.contact_number || user.user_metadata?.phone || 'Not provided';
  const shortDonorId = `#D-${user.id.slice(0, 5).toUpperCase()}`;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('nav-donor-name', fullName);
  setText('nav-blood-type', `Blood Type ${bloodType}`);
  setText('summary-full-name', fullName);
  setText('summary-blood-type', bloodType);
  setText('summary-contact', contact);
  setText('summary-email', user.email || '-');

  const donorIdEl = document.getElementById('summary-donor-id');
  if (donorIdEl) {
    donorIdEl.innerHTML = `${shortDonorId} <span class="material-symbols-outlined green">verified</span>`;
  }

  const rhLabelEl = document.getElementById('summary-rh-label');
  if (rhLabelEl) {
    rhLabelEl.textContent = bloodType.endsWith('-') ? 'Rh Negative' : 'Rh Positive';
  }

  const bloodGroupSelect = document.getElementById('bloodGroup');
  if (bloodGroupSelect && bloodType && bloodType !== 'UNKNOWN') {
    bloodGroupSelect.value = bloodType;
  }

  // Set default date to tomorrow
  const dateInput = document.getElementById('prefDate');
  if (dateInput && !dateInput.value) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    dateInput.value = tomorrow.toISOString().split('T')[0];
  }

  // 3. Load live Hospitals & Active Donation Drives
  const facilitySelect = document.getElementById('facility');
  const driveSelect = document.getElementById('drive');
  const previewName = document.getElementById('facility-preview-name');
  const previewAddr = document.getElementById('facility-preview-address');
  const drivesBadge = document.getElementById('active-drives-badge');

  let hospitalMap = {};
  let driveMap = {};

  const [{ data: hospitals, error: hospErr }, { data: drives, error: driveErr }] = await Promise.all([
    supabase.from('hospitals').select('*').order('name'),
    supabase.from('donation_drives').select('*').order('event_date', { ascending: true })
  ]);

  if (hospErr) {
    console.error('Error loading hospitals:', hospErr);
    showToast('Could not load accredited facilities: ' + hospErr.message, 'error');
  } else if (facilitySelect) {
    (hospitals || []).forEach((h) => { hospitalMap[h.id] = h; });
    facilitySelect.innerHTML =
      `<option value="" disabled selected>Select an accredited hospital or blood bank</option>` +
      (hospitals || [])
        .map((h) => `<option value="${h.id}">${h.name} (${h.location || 'Cebu'})</option>`)
        .join('');
  }

  if (!driveErr && driveSelect) {
    const activeDrives = drives || [];
    activeDrives.forEach((d) => { driveMap[d.id] = d; });

    if (drivesBadge) {
      drivesBadge.textContent = `${activeDrives.length} Active Drive${activeDrives.length === 1 ? '' : 's'}`;
    }

    driveSelect.innerHTML =
      `<option value="none" selected>None (Proceed directly to hospital/bank)</option>` +
      activeDrives
        .map((d) => {
          const title = d.title || d.drive_name || d.name || 'Community Blood Drive';
          const dateStr = d.event_date ? ` • ${d.event_date.split('T')[0]}` : '';
          return `<option value="${d.id}">${title}${dateStr}</option>`;
        })
        .join('');
  }

  // Update facility preview card when hospital changes
  function updateFacilityPreview(hospitalId) {
    const hosp = hospitalMap[hospitalId];
    if (!previewName || !previewAddr) return;
    if (!hosp) {
      previewName.innerHTML = `<span class="material-symbols-outlined red">location_on</span> Select a Facility Above`;
      previewAddr.textContent = 'Address details will appear once selected';
      return;
    }
    previewName.innerHTML = `<span class="material-symbols-outlined red">location_on</span> ${hosp.name}`;
    previewAddr.textContent = hosp.location || 'Accredited Blood Collection Center';
  }

  facilitySelect?.addEventListener('change', (e) => {
    updateFacilityPreview(e.target.value);
  });

  // Auto-select host hospital and date if donor selects a community drive from dropdown
  driveSelect?.addEventListener('change', (e) => {
    const selectedDrive = driveMap[e.target.value];
    if (!selectedDrive) return;

    if (selectedDrive.hospital_id && facilitySelect) {
      facilitySelect.value = selectedDrive.hospital_id;
      updateFacilityPreview(selectedDrive.hospital_id);
    }
    if (selectedDrive.event_date && dateInput) {
      dateInput.value = selectedDrive.event_date.split('T')[0];
    }
  });

  // 4. Pre-fill from URL Query Parameters (?drive_id=...&hospital_id=...&date=...)
  const urlParams = new URLSearchParams(window.location.search);
  const preselectedDriveId = urlParams.get('drive_id');
  const preselectedHospitalId = urlParams.get('hospital_id');
  const preselectedDate = urlParams.get('date');

  if (preselectedHospitalId && facilitySelect && hospitalMap[preselectedHospitalId]) {
    facilitySelect.value = preselectedHospitalId;
    updateFacilityPreview(preselectedHospitalId);
  }

  if (preselectedDriveId && driveSelect && driveMap[preselectedDriveId]) {
    driveSelect.value = preselectedDriveId;
    const driveObj = driveMap[preselectedDriveId];
    if (!preselectedHospitalId && driveObj.hospital_id && facilitySelect) {
      facilitySelect.value = driveObj.hospital_id;
      updateFacilityPreview(driveObj.hospital_id);
    }
    if (!preselectedDate && driveObj.event_date && dateInput) {
      dateInput.value = driveObj.event_date.split('T')[0];
    }
  }

  if (preselectedDate && dateInput) {
    dateInput.value = preselectedDate;
  }

  if (preselectedDriveId || preselectedHospitalId) {
    showToast('Selected drive and facility pre-filled for your appointment.', 'info');
  }

  // 5. Handle Booking Form Submission
  const bookingForm = document.getElementById('booking-form');
  const submitBtn = document.getElementById('submit-donation-btn');

  bookingForm?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const selectedHospitalId = facilitySelect?.value || '';
    const selectedDriveId = driveSelect?.value || 'none';
    const selectedBlood = bloodGroupSelect?.value || bloodType;
    const preferredDate = dateInput?.value || '';
    const timeWindow = document.getElementById('timeWindow')?.value || 'Morning (08:00-11:30 AM)';
    const modality =
      bookingForm.querySelector('input[name="modality"]:checked')?.value || 'Whole Blood';
    const notes = document.getElementById('notes')?.value.trim() || '';

    const checkWeight = document.getElementById('check-weight')?.checked;
    const checkTattoo = document.getElementById('check-tattoo')?.checked;
    const checkHealth = document.getElementById('check-health')?.checked;

    if (!selectedHospitalId) {
      showToast('Please select an accredited clinical facility or blood bank.', 'error');
      return;
    }

    if (!preferredDate) {
      showToast('Please choose a preferred donation date.', 'error');
      return;
    }

    if (!checkWeight || !checkTattoo || !checkHealth) {
      showToast('Please confirm all three pre-screening health checklist items.', 'error');
      return;
    }

    const originalBtnHtml = submitBtn?.innerHTML;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting Request...';
    }

    const driveLabel =
      selectedDriveId !== 'none' && driveMap[selectedDriveId]
        ? ` [Drive: ${driveMap[selectedDriveId].title || driveMap[selectedDriveId].name || selectedDriveId}]`
        : '';

    const combinedNotes = `[${modality} | ${timeWindow}]${driveLabel}${notes ? ' ' + notes : ''}`;

    const payload = {
      donor_id: user.id,
      hospital_id: selectedHospitalId,
      blood_type: selectedBlood,
      preferred_date: preferredDate,
      status: 'pending',
      notes: combinedNotes
    };

    if (selectedDriveId !== 'none') {
      payload.drive_id = selectedDriveId;
    }

    let { error: insertError } = await supabase.from('donation_records').insert(payload);

    // Fallback if drive_id column doesn't exist on donation_records yet
    if (insertError && insertError.message?.toLowerCase().includes('drive_id')) {
      delete payload.drive_id;
      const retry = await supabase.from('donation_records').insert(payload);
      insertError = retry.error;
    }

    if (insertError) {
      console.error('Donation submission error:', insertError);
      showToast('Failed to submit donation request: ' + insertError.message, 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalBtnHtml;
      }
      return;
    }

    showToast(
      'Donation request submitted! Redirecting to your donation history...',
      'success',
      'Submission Received'
    );

    setTimeout(() => {
      window.location.href = '../donation-history/index.html';
    }, 1400);
  });

  // Wire Logout
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await supabase.auth.signOut();
      window.location.href = '../../login/index.html';
    });
  }
});