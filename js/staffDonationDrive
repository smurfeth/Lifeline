const body = document.body;
const menuBtn = document.getElementById('menuBtn');

function setSidebar(open) {
  body.classList.toggle('sidebar-open', open);
  menuBtn?.setAttribute('aria-expanded', String(open));
}

menuBtn?.addEventListener('click', () => setSidebar(!body.classList.contains('sidebar-open')));
document.getElementById('sidebarClose')?.addEventListener('click', () => setSidebar(false));
document.getElementById('overlay')?.addEventListener('click', () => setSidebar(false));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setSidebar(false);
    closeDriveModal();
    closeAppsModal();
  }
});

const DRIVES_KEY = 'lifeline_drives';
const APPS_KEY = 'lifeline_drive_applications';
let staffFacilityId = '';
let staffFacilityName = '';
let staffFullName = '';
let supabaseDrives = [];

function isUuid(val) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(val || ''));
}

async function resolveHospitalIdByName(name, token) {
  if (!name || typeof SUPABASE_URL === 'undefined') return '';
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/hospitals?select=*`, {
      headers: getHeaders(token)
    });
    if (!res.ok) return '';
    const hospitals = await res.json();
    const target = name.trim().toLowerCase();
    const match = (Array.isArray(hospitals) ? hospitals : []).find(h => {
      const hName = String(h.name || h.hospital_name || '').trim().toLowerCase();
      return hName === target || hName.includes(target) || target.includes(hName);
    });
    return match?.id || '';
  } catch (e) {
    return '';
  }
}

async function loadStaffFacility() {
  const facilityInput = document.getElementById('driveFacility');
  const token = localStorage.getItem('lifeline_token');
  let userId = '';
  let metadata = {};
  try {
    const sessionUser = JSON.parse(localStorage.getItem('lifeline_user') || '{}');
    userId = sessionUser.id || '';
    metadata = sessionUser.user_metadata || {};
    staffFacilityId = metadata.hospital_id || metadata.facility_id || '';
    staffFacilityName = metadata.facility_name || metadata.facility || metadata.hospital_name || '';
    staffFullName = metadata.full_name || '';
  } catch (e) {
    userId = '';
  }

  if (token && userId && typeof SUPABASE_URL !== 'undefined') {
    try {
      const profileResponse = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?select=*&id=eq.${encodeURIComponent(userId)}`,
        { headers: getHeaders(token) }
      );
      if (profileResponse.ok) {
        const profiles = await profileResponse.json();
        const prof = profiles?.[0];
        if (prof) {
          staffFacilityId = prof.hospital_id || prof.facility_id || staffFacilityId;
          staffFacilityName = prof.facility_name || prof.facility || prof.hospital_name || staffFacilityName;
          if (prof.full_name) staffFullName = prof.full_name;
        }
      }

      if (staffFacilityId) {
        const hospitalResponse = await fetch(
          `${SUPABASE_URL}/rest/v1/hospitals?select=*&id=eq.${encodeURIComponent(staffFacilityId)}`,
          { headers: getHeaders(token) }
        );
        if (hospitalResponse.ok) {
          const hospitals = await hospitalResponse.json();
          if (hospitals?.[0]) {
            staffFacilityName = hospitals[0].name || hospitals[0].hospital_name || staffFacilityName;
          }
        }
      } else if (staffFacilityName) {
        staffFacilityId = await resolveHospitalIdByName(staffFacilityName, token);
      }
    } catch (error) {
      console.error('Could not load the staff facility:', error);
    }
  }

  if (staffFacilityName) {
    facilityInput.value = staffFacilityName;
    facilityInput.dataset.facilityId = staffFacilityId;
    const badge = document.getElementById('staffFacilityBadge');
    if (badge) {
      badge.innerHTML = `<span class="dot"></span> ${staffFacilityName}`;
    }
  } else {
    facilityInput.placeholder = 'No hospital assigned to your staff profile';
  }
}

const staffFacilityPromise = loadStaffFacility();

function belongsToStaffHospital(drive) {
  if (!staffFacilityId && !staffFacilityName) return true;
  if (staffFacilityId && drive.hospitalId && String(drive.hospitalId) === String(staffFacilityId)) {
    return true;
  }
  if (staffFacilityName && drive.facility) {
    return drive.facility.trim().toLowerCase() === staffFacilityName.trim().toLowerCase();
  }
  return false;
}

async function loadDrivesFromSupabase() {
  if (typeof SUPABASE_URL === 'undefined') return;
  const token = localStorage.getItem('lifeline_token');
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/donation_drives?select=*&order=created_at.desc`, {
      headers: getHeaders(token)
    });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows)) {
        supabaseDrives = rows.map(r => ({
          id: r.id,
          title: r.title || '',
          description: r.description || '',
          facility: r.facility_name || r.host_name || r.facility || '',
          hospitalId: r.hospital_id || '',
          contactPerson: r.contact_person || '',
          eventDate: r.event_date || r.drive_date || '',
          startTime: r.start_time || '08:00',
          endTime: r.end_time || '16:00',
          venue: r.venue || r.location || '',
          address: r.address || '',
          mapUrl: r.map_url || '',
          targetDonors: r.target_donors || r.target_units || 100,
          maxCapacity: r.max_capacity || r.target_units || 120,
          bloodTypes: Array.isArray(r.blood_types) ? r.blood_types : ['All'],
          minAge: r.min_age || 18,
          requiredDocs: r.required_docs || 'Valid Government-Issued Photo ID',
          requirements: r.requirements || '',
          appOpenDate: r.app_open_date || '',
          appCloseDate: r.app_close_date || '',
          appLimit: r.app_limit || r.max_capacity || 120,
          approvalMethod: r.approval_method || 'staff_approval',
          timeSlots: r.time_slots || '',
          appInstructions: r.app_instructions || '',
          posterDataUrl: r.poster_data_url || '',
          specialInstructions: r.special_instructions || '',
          organizerNotes: r.organizer_notes || '',
          emergencyContact: r.emergency_contact || '',
          status: r.status || 'Draft',
          createdAt: r.created_at || new Date().toISOString()
        }));
      }
    }
  } catch (e) {
    console.warn('Supabase drives fetch notice:', e);
  }
}

function getDrives() {
  const localList = JSON.parse(localStorage.getItem(DRIVES_KEY) || '[]');
  const seen = new Set(supabaseDrives.map(d => String(d.id)));
  const merged = [...supabaseDrives];
  localList.forEach(l => {
    if (!seen.has(String(l.id)) && !/^drv-2026-0[12]$/.test(String(l.id))) {
      merged.push(l);
    }
  });
  return merged.filter(belongsToStaffHospital);
}

function saveDrives(drives) {
  localStorage.setItem(DRIVES_KEY, JSON.stringify(drives));
}

function getApplications() {
  return JSON.parse(localStorage.getItem(APPS_KEY) || '[]');
}

function saveApplications(apps) {
  localStorage.setItem(APPS_KEY, JSON.stringify(apps));
}

async function syncDriveToSupabase(drive) {
  const token = localStorage.getItem('lifeline_token');
  if (!token || typeof SUPABASE_URL === 'undefined') return drive;
  if (!isUuid(staffFacilityId) && drive.facility) {
    staffFacilityId = await resolveHospitalIdByName(drive.facility, token);
  }
  const operatingHours = [formatTime12(drive.startTime), formatTime12(drive.endTime)].filter(Boolean).join(' - ') || '08:00 AM - 04:00 PM';
  const dbPayload = {
    title: drive.title,
    description: drive.description,
    host_name: drive.facility,
    facility_name: drive.facility,
    contact_person: drive.contactPerson,
    drive_date: drive.eventDate || null,
    event_date: drive.eventDate || null,
    operating_hours: operatingHours,
    start_time: drive.startTime,
    end_time: drive.endTime,
    location: drive.venue,
    venue: drive.venue,
    address: drive.address,
    target_units: drive.targetDonors,
    target_donors: drive.targetDonors,
    max_capacity: drive.maxCapacity,
    blood_types: drive.bloodTypes && drive.bloodTypes.length ? drive.bloodTypes : ['All'],
    poster_data_url: drive.posterDataUrl || '',
    app_open_date: drive.appOpenDate || null,
    app_close_date: drive.appCloseDate || null,
    app_limit: drive.appLimit || drive.maxCapacity,
    approval_method: drive.approvalMethod || 'staff_approval',
    time_slots: drive.timeSlots || '',
    app_instructions: drive.appInstructions || '',
    special_instructions: drive.specialInstructions || '',
    organizer_notes: drive.organizerNotes || '',
    emergency_contact: drive.emergencyContact || '',
    min_age: drive.minAge || 18,
    required_docs: drive.requiredDocs || '',
    requirements: drive.requirements || '',
    map_url: drive.mapUrl || '',
    status: drive.status
  };
  if (isUuid(staffFacilityId)) {
    dbPayload.hospital_id = staffFacilityId;
  }
  try {
    const isExistingDbRow = isUuid(drive.id);
    const url = isExistingDbRow
      ? `${SUPABASE_URL}/rest/v1/donation_drives?id=eq.${encodeURIComponent(drive.id)}`
      : `${SUPABASE_URL}/rest/v1/donation_drives`;
    const method = isExistingDbRow ? 'PATCH' : 'POST';
    const res = await fetch(url, {
      method,
      headers: Object.assign({}, getHeaders(token), { 'Prefer': 'return=representation' }),
      body: JSON.stringify(dbPayload)
    });
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows[0]?.id) {
        drive.id = rows[0].id;
      }
    } else {
      const errText = await res.text();
      console.warn('Supabase donation_drives save warning:', errText);
      alert('Could not sync drive to Supabase: ' + errText);
    }
  } catch (e) {
    console.warn('Supabase drive sync error:', e);
  }
  return drive;
}

let currentFilterStatus = 'all';
let currentSearchQuery = '';
let currentStep = 1;
let currentPosterDataUrl = '';
let currentAppsDriveId = null;

function formatTime12(time24) {
  if (!time24) return '';
  if (time24.includes('AM') || time24.includes('PM')) return time24;
  const [hStr, mStr] = time24.split(':');
  let h = parseInt(hStr, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

function getStatusPillClass(status) {
  switch (status) {
    case 'Published': return 'pill-green';
    case 'Pending Approval': return 'pill-amber';
    case 'Ongoing': return 'pill-blue';
    case 'Completed': return 'pill-dark';
    case 'Cancelled': return 'pill-cancel';
    default: return 'pill-draft';
  }
}

function renderKPIs(drives, apps) {
  const driveIds = new Set(drives.map(d => String(d.id)));
  const scopedApps = apps.filter(a => driveIds.has(String(a.driveId)));
  document.getElementById('kpiTotalDrives').textContent = drives.length;
  document.getElementById('kpiPendingApprovalDrives').textContent = drives.filter(d => d.status === 'Pending Approval').length;
  document.getElementById('kpiPublishedDrives').textContent = drives.filter(d => d.status === 'Published' || d.status === 'Ongoing').length;
  document.getElementById('kpiPendingApps').textContent = scopedApps.filter(a => a.status === 'Pending').length;
}

function renderDrivesTable() {
  const drives = getDrives();
  const apps = getApplications();
  renderKPIs(drives, apps);

  const filtered = drives.filter(d => {
    const matchesStatus = currentFilterStatus === 'all' || d.status === currentFilterStatus;
    const q = currentSearchQuery.trim().toLowerCase();
    const matchesSearch = !q ||
      (d.title || '').toLowerCase().includes(q) ||
      (d.facility || '').toLowerCase().includes(q) ||
      (d.venue || '').toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const tbody = document.getElementById('drivesTableBody');
  document.getElementById('drivesCountText').textContent = `Showing ${filtered.length} of ${drives.length} drives${staffFacilityName ? ` for ${staffFacilityName}` : ''}`;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:#546067;">No donation drives found for <b>${staffFacilityName || 'your hospital'}</b>. Click <b>Create Donation Drive</b> to submit one for Admin approval.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(drive => {
    const driveApps = apps.filter(a => String(a.driveId) === String(drive.id));
    const approvedCount = driveApps.filter(a => a.status === 'Approved').length;
    const pendingCount = driveApps.filter(a => a.status === 'Pending').length;
    const dateLabel = drive.eventDate
      ? new Date(drive.eventDate + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : 'TBD';

    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            ${drive.posterDataUrl ? `<img src="${drive.posterDataUrl}" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:8px;border:1px solid #E2E8F0;flex-shrink:0;">` : ''}
            <div>
              <b>${drive.title}</b>
              <small>${drive.facility}</small>
            </div>
          </div>
        </td>
        <td>
          <b>${dateLabel} &middot; ${formatTime12(drive.startTime)} - ${formatTime12(drive.endTime)}</b>
          <small>${drive.venue} &bull; ${drive.address}</small>
        </td>
        <td>
          <b>${approvedCount} / ${drive.targetDonors} Target</b>
          <small>Max Capacity: ${drive.maxCapacity} donors</small>
        </td>
        <td>
          <b>${driveApps.length} Total</b>
          <small>${pendingCount > 0 ? `<span class="red">${pendingCount} pending review</span>` : 'No pending'}</small>
        </td>
        <td>
          <span class="pill ${getStatusPillClass(drive.status)}">${drive.status}</span>
        </td>
        <td class="right">
          <div class="btn-row">
            ${drive.status === 'Draft' ? `<button class="btn btn-primary btn-sm" type="button" onclick="quickSubmitApproval('${drive.id}')">Submit for Approval</button>` : ''}
            <button class="btn btn-light btn-sm" type="button" onclick="openAppsModal('${drive.id}')">Applications (${driveApps.length})</button>
            <button class="btn btn-gray btn-sm" type="button" onclick="editDrive('${drive.id}')">Edit</button>
            <button class="btn btn-danger btn-sm" type="button" onclick="deleteDrive('${drive.id}')">Delete</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

const driveModalBackdrop = document.getElementById('driveModalBackdrop');
function setFormStep(step) {
  currentStep = step;
  document.querySelectorAll('.step-tab').forEach(t => t.classList.toggle('active', Number(t.dataset.step) === step));
  document.querySelectorAll('.form-step').forEach(s => s.classList.toggle('active', Number(s.dataset.step) === step));
  document.getElementById('prevStepBtn').style.display = step > 1 ? 'inline-flex' : 'none';
  document.getElementById('nextStepBtn').style.display = step < 5 ? 'inline-flex' : 'none';
}

document.querySelectorAll('.step-tab').forEach(tab => {
  tab.addEventListener('click', () => setFormStep(Number(tab.dataset.step)));
});
document.getElementById('prevStepBtn').addEventListener('click', () => { if (currentStep > 1) setFormStep(currentStep - 1); });
document.getElementById('nextStepBtn').addEventListener('click', () => { if (currentStep < 5) setFormStep(currentStep + 1); });

const btInputs = document.querySelectorAll('#bloodTypeChips input[type="checkbox"]');
btInputs.forEach(cb => {
  cb.addEventListener('change', () => {
    if (cb.value === 'All' && cb.checked) {
      btInputs.forEach(other => { if (other.value !== 'All') other.checked = false; });
    } else if (cb.value !== 'All' && cb.checked) {
      const allCb = document.querySelector('#bloodTypeChips input[value="All"]');
      if (allCb) allCb.checked = false;
    }
  });
});

// Poster upload preview rendered INSIDE #posterDrop
const posterDrop = document.getElementById('posterDrop');
const posterPlaceholder = document.getElementById('posterPlaceholder');
const posterFileInput = document.getElementById('posterFileInput');
const posterPreviewBox = document.getElementById('posterPreviewBox');
const posterPreviewImg = document.getElementById('posterPreviewImg');

function setPosterPreview(dataUrl) {
  currentPosterDataUrl = dataUrl || '';
  if (currentPosterDataUrl) {
    posterPreviewImg.src = currentPosterDataUrl;
    posterPreviewBox.style.display = 'block';
    if (posterPlaceholder) posterPlaceholder.style.display = 'none';
    posterDrop.style.padding = '8px';
  } else {
    posterPreviewImg.src = '';
    posterPreviewBox.style.display = 'none';
    if (posterPlaceholder) posterPlaceholder.style.display = 'block';
    posterDrop.style.padding = '';
  }
}

posterDrop.addEventListener('click', (e) => {
  if (e.target.closest('#removePosterBtn')) return;
  posterFileInput.click();
});

posterFileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 1000;
      const scale = img.width > maxW ? (maxW / img.width) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setPosterPreview(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById('removePosterBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  posterFileInput.value = '';
  setPosterPreview('');
});

function showFormAlert(msg, isError = true) {
  const el = document.getElementById('formAlert');
  el.textContent = msg;
  el.style.display = 'block';
  el.style.background = isError ? '#FFDAD6' : '#D1FAE5';
  el.style.color = isError ? '#BA1A1A' : '#065F46';
}

async function openCreateModal() {
  await staffFacilityPromise;
  document.getElementById('driveForm').reset();
  document.getElementById('editingDriveId').value = '';
  document.getElementById('driveModalTitle').textContent = 'Create Donation Drive';
  document.getElementById('modalStatusBadge').textContent = 'Pending Approval';
  document.getElementById('modalStatusBadge').className = 'pill pill-amber';
  document.getElementById('driveFacility').value = staffFacilityName;
  document.getElementById('driveFacility').dataset.facilityId = staffFacilityId;
  if (staffFullName) {
    document.getElementById('driveContact').value = staffFullName;
  }
  document.getElementById('driveStatusSelect').value = 'Pending Approval';
  document.getElementById('driveApprovalMethod').value = 'staff_approval';
  document.getElementById('driveTargetDonors').value = 100;
  document.getElementById('driveMaxCapacity').value = 120;
  document.getElementById('driveMinAge').value = 18;
  document.getElementById('formAlert').style.display = 'none';
  setPosterPreview('');
  setFormStep(1);
  driveModalBackdrop.classList.add('open');
}

function closeDriveModal() {
  driveModalBackdrop.classList.remove('open');
}

window.editDrive = async function(id) {
  await staffFacilityPromise;
  const drive = getDrives().find(d => String(d.id) === String(id));
  if (!drive) return;
  document.getElementById('editingDriveId').value = drive.id;
  document.getElementById('driveModalTitle').textContent = 'Edit Donation Drive';
  document.getElementById('modalStatusBadge').textContent = drive.status;
  document.getElementById('modalStatusBadge').className = `pill ${getStatusPillClass(drive.status)}`;
  document.getElementById('driveTitle').value = drive.title || '';
  document.getElementById('driveDesc').value = drive.description || '';
  document.getElementById('driveFacility').value = staffFacilityName || drive.facility || '';
  document.getElementById('driveFacility').dataset.facilityId = staffFacilityId;
  document.getElementById('driveContact').value = drive.contactPerson || '';
  document.getElementById('driveDate').value = drive.eventDate || '';
  document.getElementById('driveStartTime').value = drive.startTime || '08:00';
  document.getElementById('driveEndTime').value = drive.endTime || '16:00';
  document.getElementById('driveVenue').value = drive.venue || '';
  document.getElementById('driveAddress').value = drive.address || '';
  document.getElementById('driveMapUrl').value = drive.mapUrl || '';
  document.getElementById('driveTargetDonors').value = drive.targetDonors || 100;
  document.getElementById('driveMaxCapacity').value = drive.maxCapacity || 120;
  document.getElementById('driveMinAge').value = drive.minAge || 18;
  document.getElementById('driveReqDocs').value = drive.requiredDocs || '';
  document.getElementById('driveRequirements').value = drive.requirements || '';
  document.getElementById('driveAppOpen').value = drive.appOpenDate || '';
  document.getElementById('driveAppClose').value = drive.appCloseDate || '';
  document.getElementById('driveAppLimit').value = drive.appLimit || '';
  document.getElementById('driveApprovalMethod').value = drive.approvalMethod || 'staff_approval';
  document.getElementById('driveTimeSlots').value = drive.timeSlots || '';
  document.getElementById('driveAppInstructions').value = drive.appInstructions || '';
  document.getElementById('driveSpecialInst').value = drive.specialInstructions || '';
  document.getElementById('driveOrgNotes').value = drive.organizerNotes || '';
  document.getElementById('driveEmergencyContact').value = drive.emergencyContact || '';
  document.getElementById('driveStatusSelect').value = drive.status || 'Draft';

  const selectedBts = drive.bloodTypes && drive.bloodTypes.length ? drive.bloodTypes : ['All'];
  btInputs.forEach(cb => { cb.checked = selectedBts.includes(cb.value); });

  setPosterPreview(drive.posterDataUrl || '');
  document.getElementById('formAlert').style.display = 'none';
  setFormStep(1);
  driveModalBackdrop.classList.add('open');
};

async function collectAndSaveDrive(forcedStatus) {
  await staffFacilityPromise;
  const title = document.getElementById('driveTitle').value.trim();
  const description = document.getElementById('driveDesc').value.trim();
  const facility = staffFacilityName;
  const contactPerson = document.getElementById('driveContact').value.trim();
  const eventDate = document.getElementById('driveDate').value;
  const startTime = document.getElementById('driveStartTime').value;
  const endTime = document.getElementById('driveEndTime').value;
  const venue = document.getElementById('driveVenue').value.trim();
  const address = document.getElementById('driveAddress').value.trim();
  const targetDonors = parseInt(document.getElementById('driveTargetDonors').value, 10) || 100;
  const maxCapacity = parseInt(document.getElementById('driveMaxCapacity').value, 10) || 120;
  const appCloseDate = document.getElementById('driveAppClose').value;

  if (!facility) {
    setFormStep(1);
    showFormAlert('Your account is not linked to an assigned hospital yet. Please contact the Administrator.');
    return;
  }

  if (forcedStatus === 'Pending Approval') {
    if (!title || !description || !facility || !contactPerson) {
      setFormStep(1);
      showFormAlert('Please complete all required fields in Section 1 (Drive Information).');
      return;
    }
    if (!eventDate || !startTime || !endTime || !venue || !address) {
      setFormStep(2);
      showFormAlert('Please complete all required fields in Section 2 (Schedule and Location).');
      return;
    }
    if (maxCapacity < targetDonors) {
      setFormStep(3);
      showFormAlert('Maximum Donor Capacity should be greater than or equal to Target Number of Donors.');
      return;
    }
    if (!appCloseDate) {
      setFormStep(4);
      showFormAlert('Please set an Application Closing Date (Deadline) in Section 4.');
      return;
    }
  } else if (!title) {
    setFormStep(1);
    showFormAlert('Please enter at least a Donation Drive Title before saving a draft.');
    return;
  }

  const submitBtn = document.getElementById('publishDriveBtn');
  const draftBtn = document.getElementById('saveDraftBtn');
  submitBtn.disabled = true;
  draftBtn.disabled = true;

  const selectedBts = Array.from(btInputs).filter(cb => cb.checked).map(cb => cb.value);
  const editingId = document.getElementById('editingDriveId').value;
  const status = forcedStatus || 'Pending Approval';

  let driveObj = {
    id: editingId || ('drv-' + Date.now()),
    title,
    description,
    facility,
    hospitalId: staffFacilityId,
    contactPerson,
    eventDate,
    startTime,
    endTime,
    venue,
    address,
    mapUrl: document.getElementById('driveMapUrl').value.trim(),
    targetDonors,
    maxCapacity,
    bloodTypes: selectedBts.length ? selectedBts : ['All'],
    minAge: parseInt(document.getElementById('driveMinAge').value, 10) || 18,
    requiredDocs: document.getElementById('driveReqDocs').value.trim(),
    requirements: document.getElementById('driveRequirements').value.trim(),
    appOpenDate: document.getElementById('driveAppOpen').value,
    appCloseDate,
    appLimit: parseInt(document.getElementById('driveAppLimit').value, 10) || maxCapacity,
    approvalMethod: document.getElementById('driveApprovalMethod').value,
    timeSlots: document.getElementById('driveTimeSlots').value.trim(),
    appInstructions: document.getElementById('driveAppInstructions').value.trim(),
    posterDataUrl: currentPosterDataUrl,
    specialInstructions: document.getElementById('driveSpecialInst').value.trim(),
    organizerNotes: document.getElementById('driveOrgNotes').value.trim(),
    emergencyContact: document.getElementById('driveEmergencyContact').value.trim(),
    status,
    createdAt: new Date().toISOString()
  };

  driveObj = await syncDriveToSupabase(driveObj);
  const allLocal = JSON.parse(localStorage.getItem(DRIVES_KEY) || '[]');
  const idx = allLocal.findIndex(d => String(d.id) === String(editingId || driveObj.id));
  if (idx >= 0) allLocal[idx] = driveObj;
  else allLocal.unshift(driveObj);
  saveDrives(allLocal);

  await loadDrivesFromSupabase();
  submitBtn.disabled = false;
  draftBtn.disabled = false;
  closeDriveModal();
  renderDrivesTable();
}

document.getElementById('btnCreateDrive').addEventListener('click', openCreateModal);
document.getElementById('closeDriveModal').addEventListener('click', closeDriveModal);
document.getElementById('saveDraftBtn').addEventListener('click', () => collectAndSaveDrive('Draft'));
document.getElementById('publishDriveBtn').addEventListener('click', () => collectAndSaveDrive('Pending Approval'));

window.quickSubmitApproval = async function(id) {
  const drives = getDrives();
  const drive = drives.find(d => String(d.id) === String(id));
  if (!drive) return;
  drive.status = 'Pending Approval';
  await syncDriveToSupabase(drive);
  const allLocal = JSON.parse(localStorage.getItem(DRIVES_KEY) || '[]');
  const lIdx = allLocal.findIndex(d => String(d.id) === String(id));
  if (lIdx >= 0) {
    allLocal[lIdx].status = 'Pending Approval';
    saveDrives(allLocal);
  }
  await loadDrivesFromSupabase();
  renderDrivesTable();
};

window.deleteDrive = async function(id) {
  if (!confirm('Delete this donation drive? This cannot be undone.')) return;
  if (isUuid(id) && typeof SUPABASE_URL !== 'undefined') {
    const token = localStorage.getItem('lifeline_token');
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/donation_drives?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getHeaders(token)
      });
    } catch (e) {
      console.warn('Supabase delete drive warning:', e);
    }
  }
  const allLocal = JSON.parse(localStorage.getItem(DRIVES_KEY) || '[]').filter(d => String(d.id) !== String(id));
  saveDrives(allLocal);
  await loadDrivesFromSupabase();
  renderDrivesTable();
};

const appsModalBackdrop = document.getElementById('appsModalBackdrop');
window.openAppsModal = function(driveId) {
  currentAppsDriveId = driveId;
  const drive = getDrives().find(d => String(d.id) === String(driveId));
  document.getElementById('appsModalTitle').textContent = `Applications: ${drive ? drive.title : 'Donation Drive'}`;
  renderAppsList();
  appsModalBackdrop.classList.add('open');
};

function closeAppsModal() {
  appsModalBackdrop.classList.remove('open');
}

function renderAppsList() {
  const container = document.getElementById('appsListContainer');
  const apps = getApplications().filter(a => String(a.driveId) === String(currentAppsDriveId));
  if (apps.length === 0) {
    container.innerHTML = `<p class="muted" style="text-align:center;padding:28px;">No donor applications submitted for this drive yet. When donors apply from the Donor Portal, they will appear here for staff approval.</p>`;
    return;
  }

  container.innerHTML = apps.map(app => {
    const pillClass = app.status === 'Approved' ? 'pill-green' : app.status === 'Rejected' ? 'pill-cancel' : 'pill-amber';
    return `
      <div class="app-row">
        <div class="app-info">
          <b>${app.donorName} <span class="pill ${pillClass}">${app.status}</span></b>
          <div class="app-meta">
            Blood Type: <b>${app.bloodType || 'Unknown'}</b> &bull;
            Preferred Slot: <b>${app.timeSlot || 'Any'}</b><br>
            Contact: ${app.email || '-'} &bull; Applied: ${new Date(app.appliedAt).toLocaleDateString()}
          </div>
        </div>
        <div class="app-actions">
          ${app.status !== 'Approved' ? `<button class="btn btn-primary btn-sm" type="button" onclick="updateAppStatus('${app.id}', 'Approved')">Approve</button>` : ''}
          ${app.status !== 'Rejected' ? `<button class="btn btn-danger btn-sm" type="button" onclick="updateAppStatus('${app.id}', 'Rejected')">Reject</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

window.updateAppStatus = function(appId, newStatus) {
  const apps = getApplications();
  const target = apps.find(a => String(a.id) === String(appId));
  if (target) {
    target.status = newStatus;
    target.reviewedAt = new Date().toISOString();
    saveApplications(apps);
    renderAppsList();
    renderDrivesTable();
  }
};

document.getElementById('closeAppsModal').addEventListener('click', closeAppsModal);
document.getElementById('doneAppsModal').addEventListener('click', closeAppsModal);

document.querySelectorAll('#statusTabs .tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('#statusTabs .tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentFilterStatus = tab.dataset.status;
    renderDrivesTable();
  });
});

document.getElementById('driveSearchInput').addEventListener('input', (e) => {
  currentSearchQuery = e.target.value;
  renderDrivesTable();
});

document.addEventListener('DOMContentLoaded', async () => {
  if (typeof populateStaffUI === 'function') {
    await populateStaffUI();
  }
  await staffFacilityPromise;
  await loadDrivesFromSupabase();

  const logoutBtn = document.querySelector('.nav-item.logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      signOutUser();
    });
  }

  const notifBtn = document.getElementById('notifBtn');
  const notifPanel = document.getElementById('notifPanel');
  const bellDot = document.getElementById('bellDot');
  const notifList = document.getElementById('notifList');
  const markAllReadBtn = document.getElementById('markAllRead');

  if (notifBtn && notifPanel) {
    notifBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      notifPanel.style.display = notifPanel.style.display !== 'none' ? 'none' : 'block';
    });
    document.addEventListener('click', (e) => {
      if (!notifPanel.contains(e.target) && !notifBtn.contains(e.target)) {
        notifPanel.style.display = 'none';
      }
    });
  }

  function renderNotifs() {
    if (!notifList) return;
    const pendingApps = getApplications().filter(a => a.status === 'Pending').length;
    const items = [
      {
        icon: 'event_available',
        color: 'amber',
        title: pendingApps > 0 ? `${pendingApps} Pending Drive Application${pendingApps > 1 ? 's' : ''}` : 'Drive Applications Up to Date',
        desc: pendingApps > 0 ? 'Donors are waiting for staff approval on published drives.' : 'All donor drive applications have been reviewed.',
        time: 'Donation Drives',
        unread: pendingApps > 0
      }
    ];
    const readSet = JSON.parse(localStorage.getItem('lifeline_staff_notif_read') || '[]');
    const unreadCount = items.filter((n, i) => n.unread && !readSet.includes(i)).length;
    if (bellDot) bellDot.style.display = unreadCount > 0 ? 'block' : 'none';
    notifList.innerHTML = items.map((n, i) => `
      <div class="notif-item ${n.unread && !readSet.includes(i) ? 'unread' : ''}">
        <div class="notif-icon ${n.color}"><span class="material-symbols-outlined">${n.icon}</span></div>
        <div class="notif-body">
          <div class="notif-title">${n.title}</div>
          <div class="notif-desc">${n.desc}</div>
          <div class="notif-time">${n.time}</div>
        </div>
      </div>
    `).join('');
  }

  if (markAllReadBtn) {
    markAllReadBtn.onclick = () => {
      localStorage.setItem('lifeline_staff_notif_read', JSON.stringify([0]));
      renderNotifs();
    };
  }

  renderNotifs();
  renderDrivesTable();
});