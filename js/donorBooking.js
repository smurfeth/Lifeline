// js/donorBooking.js — Live Donor Booking, Toast Alerts & Drive Pre-fill with Poster Banner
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

// Helper to swap the 567x176 placeholder banner in Card 2 with the drive's poster_url
function updateSelectedDriveBanner(drive, hospitalName = '') {
  const posterUrl =
    drive?.poster_url ||
    drive?.image_url ||
    (drive?.id ? localStorage.getItem(`lifeline_drive_poster_${drive.id}`) : null);

  const bannerImg =
    document.querySelector('#selectedDriveImg, #selected-drive-img, .selected-drive img, .drive-banner img') ||
    Array.from(document.querySelectorAll('img')).find(
      (img) =>
        img.src.includes('567x176') ||
        img.src.includes('placehold.co') ||
        img.dataset.driveBanner === 'true'
    );

  if (bannerImg) {
    bannerImg.dataset.driveBanner = 'true';
    if (posterUrl) {
      bannerImg.src = posterUrl;
      bannerImg.alt = drive?.title || 'Selected Donation Drive';
      bannerImg.style.objectFit = 'cover';
    }
  }

  const setBannerText = (selectors, text) => {
    if (!text) return;
    const el = document.querySelector(selectors);
    if (el) el.textContent = text;
  };

  if (drive) {
    setBannerText('#selectedDriveTitle, #selected-drive-title', drive.title);
    const venueLoc = [drive.venue_details || drive.venue, drive.location || drive.address]
      .filter(Boolean)
      .join(' • ');
    setBannerText('#selectedDriveLocation, #selected-drive-location', venueLoc);
    if (hospitalName) {
      setBannerText('#selectedDriveHost, #selected-drive-host', hospitalName);
    }
  }
}

// Load Hospitals & Active Drives from Supabase into Card 2 Dropdowns
async function loadFacilitiesAndDrives() {
  const hospitalSelect = document.getElementById('facility');
  const driveSelect = document.getElementById('drive');
  const dateInput = document.getElementById('prefDate');
  const driveMap = {};
  const hospitalMap = {};

  function updateFacilityPreview() {
    if (!hospitalSelect || hospitalSelect.selectedIndex < 0) return;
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

  if (hospitalSelect) {
    const { data: hospitals, error } = await supabase.from('hospitals').select('*');
    if (error) {
      console.error('Error loading hospitals:', error.message);
      hospitalSelect.innerHTML = `<option value="" disabled selected>Error: ${error.message}</option>`;
    } else if (hospitals && hospitals.length > 0) {
      hospitalSelect.innerHTML =
        '<option value="" disabled selected>Select an accredited hospital or blood bank...</option>';
      hospitals.forEach((h) => {
        hospitalMap[h.id] = h;
        const opt = document.createElement('option');
        opt.value = h.id;
        opt.textContent = h.name || h.hospital_name || 'Partner Facility';
        opt.dataset.address = h.location || h.city || h.address || 'Accredited Partner Facility';
        hospitalSelect.appendChild(opt);
      });
      hospitalSelect.addEventListener('change', updateFacilityPreview);
    } else {
      hospitalSelect.innerHTML = '<option value="" disabled selected>No hospitals found in database</option>';
    }
  }

  if (driveSelect) {
    const { data: drives, error } = await supabase.from('donation_drives').select('*');
    if (!error && drives && drives.length > 0) {
      const badge = document.getElementById('active-drives-badge');
      if (badge) badge.textContent = `${drives.length} Active Drives`;

      drives.forEach((d) => {
        driveMap[d.id] = d;
        const opt = document.createElement('option');
        opt.value = d.id;
        const loc = d.location || d.city || d.address || '';
        opt.textContent = loc ? `${d.title} (${loc})` : d.title;
        driveSelect.appendChild(opt);
      });

      driveSelect.addEventListener('change', () => {
        const selectedDrive = driveMap[driveSelect.value];
        if (!selectedDrive) return;

        const hospId = selectedDrive.hospital_id || selectedDrive.facility_id;
        if (hospId && hospitalSelect) {
          hospitalSelect.value = hospId;
          updateFacilityPreview();
        }
        const eventDate = selectedDrive.event_date || selectedDrive.drive_date || '';
        if (eventDate && dateInput) {
          dateInput.value = eventDate.split('T')[0];
        }
        const hostName = hospitalMap[hospId]?.name || selectedDrive.host_name || '';
        updateSelectedDriveBanner(selectedDrive, hostName);
      });
    }
  }

  // Pre-fill from URL Query Parameters (supports both ?drive=...&facility=... and ?drive_id=...&hospital_id=...)
  const params = new URLSearchParams(window.location.search);
  const preselectedDriveId = params.get('drive') || params.get('drive_id');
  const preselectedHospitalId = params.get('facility') || params.get('hospital_id');
  const preselectedDate = params.get('date');

  if (preselectedHospitalId && hospitalSelect) {
    hospitalSelect.value = preselectedHospitalId;
    updateFacilityPreview();
  }

  if (preselectedDriveId) {
    if (driveSelect) driveSelect.value = preselectedDriveId;

    const matchedDrive = driveMap[preselectedDriveId];
    const resolvedHospId =
      preselectedHospitalId || matchedDrive?.hospital_id || matchedDrive?.facility_id;

    if (resolvedHospId && hospitalSelect) {
      hospitalSelect.value = resolvedHospId;
      updateFacilityPreview();
    }

    if (matchedDrive) {
      const hostName = hospitalMap[resolvedHospId]?.name || params.get('host') || '';
      updateSelectedDriveBanner(matchedDrive, hostName);
    }
  }

  if (preselectedDate && dateInput) {
    dateInput.value = preselectedDate.split('T')[0];
  }

  if (preselectedDriveId || preselectedHospitalId) {
    showToast('Selected donation drive and host facility pre-filled.', 'info');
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
  const hospitalId = document.getElementById('facility')?.value;
  const driveId = document.getElementById('drive')?.value;

  if (!hospitalId || !preferredDate) {
    showToast(
      'Please select both a Preferred Date and an Accredited Clinical Facility.',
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