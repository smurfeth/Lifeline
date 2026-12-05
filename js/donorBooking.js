// js/donorBooking.js — Live Donor Booking, Toast Alerts & Drive Pre-fill
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Verify active user session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = '../../login/index.html';
    return;
  }

  // Set default date input to tomorrow if empty
  const dateInput = document.getElementById('prefDate');
  if (dateInput && !dateInput.value) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    dateInput.value = tomorrow.toISOString().split('T')[0];
  }

  // 2. Populate Card 1 (Donor Profile) & Card 2 (Facilities & Drives)
  await loadDonorProfile(user);
  await loadFacilitiesAndDrives();
  await updateDriveEligibility(user.id);

  const prefDateInput = document.getElementById('prefDate');
  prefDateInput?.addEventListener('change', () => updateDriveEligibility(user.id));

  // 3. Handle Form Submission
  const bookingForm = document.getElementById('booking-form');
  if (bookingForm) {
    bookingForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await handleDonationSubmit(user.id);
    });
  }

  // 4. Wire Logout Button
  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await supabase.auth.signOut();
      window.location.href = '../../login/index.html';
    });
  }
});

function setDrivePreviewImage(candidates) {
  const image = document.getElementById('drive-preview-image');
  const placeholder = document.getElementById('drive-image-placeholder');
  if (!image || !placeholder) return;

  const sources = candidates
    .filter((value) => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => /^https?:\/\//i.test(value) || /^data:image\//i.test(value));
  let sourceIndex = 0;

  image.hidden = true;
  placeholder.hidden = false;

  function tryNextSource() {
    if (sourceIndex >= sources.length) {
      image.removeAttribute('src');
      return;
    }

    image.onload = () => {
      image.hidden = false;
      placeholder.hidden = true;
    };
    image.onerror = () => {
      tryNextSource();
    };
    image.src = sources[sourceIndex];
    sourceIndex += 1;
  }

  tryNextSource();
}

// Auto-fill Card 1 & Pre-select Blood Type in Card 2
async function loadDonorProfile(user) {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error || !profile) {
    console.error('Error fetching donor profile:', error?.message);
    return;
  }

  const setText = (id, value) => {
    const el = document.getElementById(id);
    if (el && value) el.textContent = value;
  };

  setText('nav-donor-name', profile.full_name || user.email);
  setText('summary-full-name', profile.full_name || 'Verified Donor');
  setText('summary-contact', profile.contact_number || profile.phone || 'Not provided');
  setText('summary-email', user.email);

  const donorIdEl = document.getElementById('summary-donor-id');
  if (donorIdEl) {
    donorIdEl.innerHTML = `#D-${user.id.slice(0, 5).toUpperCase()} <span class="material-symbols-outlined green">verified</span>`;
  }

  if (profile.blood_type) {
    setText('nav-blood-type', `Blood Type ${profile.blood_type}`);
    setText('summary-blood-type', profile.blood_type);
    setText(
      'summary-rh-label',
      profile.blood_type.includes('-') ? 'Rh Negative' : 'Rh Positive'
    );

    const bloodSelect = document.getElementById('bloodGroup');
    if (bloodSelect) bloodSelect.value = profile.blood_type;
  }
}

// Load Hospitals & Active Drives from Supabase into Card 2 Dropdowns
async function loadFacilitiesAndDrives() {
  const hospitalSelect = document.getElementById('facility');
  const driveSelect = document.getElementById('drive');
  const dateInput = document.getElementById('prefDate');
  const driveHospitalMap = {};
  const isSelect = (element) => element?.tagName === 'SELECT';

  function updateFacilityPreview() {
    if (!isSelect(hospitalSelect) || hospitalSelect.selectedIndex < 0) return;
    const selected = hospitalSelect.options[hospitalSelect.selectedIndex];
    if (!selected || !selected.value) return;

    const nameEl = document.getElementById('facility-preview-name');
    const addrEl = document.getElementById('facility-preview-address');
    if (nameEl) {
      nameEl.innerHTML = `<span class="material-symbols-outlined red">location_on</span> ${selected.textContent}`;
    }
    if (addrEl) {
      addrEl.textContent = selected.dataset.address || 'Accredited Partner Facility';
    }
  }

  if (isSelect(hospitalSelect)) {
    const { data: hospitals, error } = await supabase.from('hospitals').select('*');

    if (error) {
      console.error('Error loading hospitals:', error.message);
      hospitalSelect.innerHTML = `<option value="" disabled selected>Error: ${error.message}</option>`;
    } else if (hospitals && hospitals.length > 0) {
      hospitalSelect.innerHTML =
        '<option value="" disabled selected>Select an accredited hospital or blood bank...</option>';

      hospitals.forEach((h) => {
        const opt = document.createElement('option');
        opt.value = h.id;
        opt.textContent = h.name || h.hospital_name || 'Partner Facility';
        opt.dataset.address = h.location || h.city || h.address || 'Accredited Partner Facility';
        hospitalSelect.appendChild(opt);
      });

      hospitalSelect.addEventListener('change', updateFacilityPreview);
    } else {
      hospitalSelect.innerHTML =
        '<option value="" disabled selected>No hospitals found in database</option>';
    }
  }

  if (isSelect(driveSelect)) {
    const { data: drives, error } = await supabase.from('donation_drives').select('*');

    if (!error && drives && drives.length > 0) {
      const badge = document.getElementById('active-drives-badge');
      if (badge) badge.textContent = `${drives.length} Active Drives`;

      drives.forEach((d) => {
        const opt = document.createElement('option');
        opt.value = d.id;
        const loc = d.location || d.city || d.address || '';
        opt.textContent = loc ? `${d.title} (${loc})` : d.title;
        driveSelect.appendChild(opt);

        if (d.hospital_id) {
          driveHospitalMap[d.id] = {
            hospitalId: d.hospital_id,
            eventDate: d.event_date || d.drive_date || ''
          };
        }
      });

      driveSelect.addEventListener('change', () => {
        const info = driveHospitalMap[driveSelect.value];
        if (!info) return;
        if (info.hospitalId && isSelect(hospitalSelect)) {
          hospitalSelect.value = info.hospitalId;
          updateFacilityPreview();
        }
        if (info.eventDate && dateInput) {
          dateInput.value = info.eventDate.split('T')[0];
        }
      });
    }
  }

  // Pre-fill from URL Query Parameters (?drive_id=...&hospital_id=...&date=...)
  const params = new URLSearchParams(window.location.search);
  const selectedDriveId = params.get('drive') || params.get('drive_id');
  const preselectedDriveId = params.get('drive_id');
  const preselectedHospitalId = params.get('hospital_id');
  const preselectedDate = params.get('date');

  if (selectedDriveId) {
    const { data: selectedDrive, error } = await supabase
      .from('donation_drives')
      .select('*')
      .eq('id', selectedDriveId)
      .maybeSingle();

    if (error) {
      console.error('Error loading selected donation drive:', error.message);
    } else if (selectedDrive) {
      const driveTitle = selectedDrive.title || params.get('name') || 'Donation drive';
      const previewImage = document.getElementById('drive-preview-image');
      if (previewImage) previewImage.alt = `${driveTitle} poster`;
      setDrivePreviewImage([
        selectedDrive.poster_data_url,
        selectedDrive.posterDataUrl,
        selectedDrive.poster_url,
        selectedDrive.image_url
      ]);
    }
  }

  if (preselectedHospitalId && isSelect(hospitalSelect)) {
    hospitalSelect.value = preselectedHospitalId;
    updateFacilityPreview();
  }

  if (preselectedDriveId && isSelect(driveSelect)) {
    driveSelect.value = preselectedDriveId;
    if (!preselectedHospitalId && driveHospitalMap[preselectedDriveId]?.hospitalId && isSelect(hospitalSelect)) {
      hospitalSelect.value = driveHospitalMap[preselectedDriveId].hospitalId;
      updateFacilityPreview();
    }
  }

  if (preselectedDate && dateInput) {
    dateInput.value = preselectedDate;
  }

  if (preselectedDriveId || preselectedHospitalId) {
    showToast('Selected donation drive and host facility pre-filled.', 'info');
  }
}

function parseDateOnly(value) {
  if (!value) return null;
  const datePart = String(value).split('T')[0];
  const parts = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!parts) return null;
  return new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
}

function formatDate(value) {
  const date = typeof value === 'string' ? parseDateOnly(value) : value;
  if (!date || Number.isNaN(date.getTime())) return 'an available date';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

async function getDriveEligibility(donorId, driveDateValue) {
  const driveDate = parseDateOnly(driveDateValue);
  if (!driveDate) {
    return { eligible: false, eligibleDate: null };
  }

  const { data: completedRecords, error } = await supabase
    .from('donation_records')
    .select('preferred_date, created_at')
    .eq('donor_id', donorId)
    .eq('status', 'completed');

  if (error) {
    throw error;
  }

  let latestDonation = null;
  (completedRecords || []).forEach((record) => {
    const donationDate = parseDateOnly(record.preferred_date || record.created_at);
    if (donationDate && (!latestDonation || donationDate > latestDonation)) {
      latestDonation = donationDate;
    }
  });

  if (!latestDonation) {
    return { eligible: true, eligibleDate: driveDate };
  }

  const eligibleDate = new Date(latestDonation);
  eligibleDate.setDate(eligibleDate.getDate() + 56);

  return {
    eligible: driveDate >= eligibleDate,
    eligibleDate
  };
}

async function updateDriveEligibility(donorId) {
  const driveDate = document.getElementById('prefDate')?.value;
  const statusEl = document.getElementById('submission-eligibility-status');
  const submitBtn = document.getElementById('submit-donation-btn');
  const driveId = document.getElementById('drive')?.value;

  try {
    const eligibility = await getDriveEligibility(donorId, driveDate);
    if (eligibility.eligible) {
      if (statusEl) {
        statusEl.textContent = 'Immediate Clearance';
        statusEl.style.color = 'var(--green)';
      }
      if (submitBtn && driveId && driveId !== 'none') submitBtn.disabled = false;
    } else {
      if (statusEl) {
        statusEl.textContent = `Eligible ${formatDate(eligibility.eligibleDate)} onward`;
        statusEl.style.color = 'var(--red)';
      }
      if (submitBtn) submitBtn.disabled = true;
    }
  } catch (error) {
    console.error('Unable to verify 56-day eligibility:', error);
    if (statusEl) statusEl.textContent = 'Unable to verify clearance';
    if (submitBtn) submitBtn.disabled = true;
  }
}

// Validate & Insert Donation Request directly into Supabase
async function handleDonationSubmit(donorId) {
  const checkWeight = document.getElementById('check-weight')?.checked;
  const checkTattoo = document.getElementById('check-tattoo')?.checked;
  const checkHealth = document.getElementById('check-health')?.checked;

  if (!checkWeight || !checkTattoo || !checkHealth) {
    showToast(
      'Please confirm all three Pre-Screening Health Checklist items in Card 3 before submitting.',
      'error'
    );
    return;
  }

  const bloodType = document.getElementById('bloodGroup')?.value;
  const preferredDate = document.getElementById('prefDate')?.value;
  const slotTime = document.getElementById('slotTime')?.value;
  const volumeMl = document.querySelector('input[name="volumeMl"]:checked')?.value;
  const hospitalId = document.getElementById('facility')?.value;
  const driveId = document.getElementById('drive')?.value;

  if (!hospitalId || !preferredDate || !slotTime || !['350', '450', '500'].includes(volumeMl)) {
    showToast(
      'Please choose a drive date, an available time slot, a blood amount, and an accredited clinical facility.',
      'error'
    );
    return;
  }

  let eligibility;
  try {
    eligibility = await getDriveEligibility(donorId, preferredDate);
  } catch (error) {
    console.error('Unable to verify 56-day eligibility:', error);
    showToast('Could not verify your donation eligibility. Please try again.', 'error');
    return;
  }
  if (!eligibility.eligible) {
    showToast(
      `You are not eligible to donate on ${formatDate(preferredDate)}. Your next safe donation date is ${formatDate(eligibility.eligibleDate)}.`,
      'error'
    );
    return;
  }

  const { data: activeRecords, error: activeError } = await supabase
    .from('donation_records')
    .select('id,status')
    .eq('donor_id', donorId)
    .in('status', ['pending', 'approved']);

  if (activeError) {
    showToast('Could not verify existing donation requests. Please try again.', 'error');
    return;
  }

  if (activeRecords && activeRecords.length > 0) {
    showToast(
      'You already have an active donation request. Wait until it is completed or declined before submitting another.',
      'error'
    );
    return;
  }

  const submitBtn = document.getElementById('submit-donation-btn');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitting request...';
  }

  const recordPayload = {
    donor_id: donorId,
    hospital_id: hospitalId,
    blood_type: bloodType,
    preferred_date: preferredDate,
    slot_time: slotTime,
    volume_ml: Number(volumeMl),
    status: 'pending'
  };

  if (driveId && driveId !== 'none' && driveId !== '') {
    recordPayload.drive_id = driveId;
  }

  let { data, error } = await supabase
    .from('donation_records')
    .insert([recordPayload])
    .select();

  // Fallback if drive_id column isn't present in donation_records yet
  if (error && error.message?.toLowerCase().includes('drive_id')) {
    delete recordPayload.drive_id;
    const retry = await supabase.from('donation_records').insert([recordPayload]).select();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    console.error('Supabase insert error:', error);
    showToast('Database Error: ' + error.message, 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = '<span class="material-symbols-outlined">send</span> Submit Donation Record';
    }
  } else {
    console.log('Inserted donation record:', data);
    showToast(
      'Donation record successfully saved! Redirecting to your donation history...',
      'success',
      'Submission Received'
    );
    setTimeout(() => {
      window.location.href = '../donation-history/index.html';
    }, 1400);
  }
}