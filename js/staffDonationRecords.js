import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';
import { openDonationCertificate } from './donationCertificate.js';

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[char]));

const normalizedStatus = (record) => String(record.status || 'pending').trim().toLowerCase();

function formatDate(value) {
  if (!value) return '—';
  const dateInput = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T00:00:00` : value;
  const date = new Date(dateInput);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatTime(value) {
  const [hours, minutes] = String(value).split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

document.addEventListener('DOMContentLoaded', async () => {
  const recordsBody = document.getElementById('donationRecordsBody');
  const recordsSearch = document.getElementById('recordsSearch');
  const statusFilter = document.getElementById('recordsStatus');
  const rangeFilter = document.getElementById('recordsRange');
  const recordsCount = document.getElementById('recordsCount');
  const recordsFooter = document.getElementById('recordsFooter');
  const bloodFilterButtons = [...document.querySelectorAll('#bloodFilters [data-blood]')];
  const kpiFilterButtons = [...document.querySelectorAll('[data-status-filter]')];
  const printRosterButton = document.getElementById('printRosterBtn');
  const exportRecordsButton = document.getElementById('exportRecordsBtn');
  const newManualEntryButton = document.getElementById('newManualEntryBtn');
  const manualEntryDialog = document.getElementById('manualEntryDialog');
  const manualEntryForm = document.getElementById('manualEntryForm');
  const manualDonorSelect = document.getElementById('manualDonor');
  const manualBloodType = document.getElementById('manualBloodType');
  const manualDate = document.getElementById('manualDate');
  const completedRecordId = new URLSearchParams(window.location.search).get('completed');
  let selectedBlood = 'all';
  let records = [];
  let visibleRecords = [];
  let profilesById = {};
  let hospitalsById = {};
  let hospitalId = '';
  let loadFailed = false;

  function updateStats() {
    const pending = records.filter((record) => normalizedStatus(record) === 'pending').length;
    const approved = records.filter((record) => normalizedStatus(record) === 'approved').length;
    const completed = records.filter((record) => normalizedStatus(record) === 'completed');
    const collectedMl = completed.reduce((total, record) => {
      const volume = Number(record.volume_ml);
      return total + (Number.isFinite(volume) && volume > 0 ? volume : 450);
    }, 0);
    const donors = new Set(records.map((record) => record.donor_id).filter(Boolean));

    document.getElementById('recordsPending').textContent = pending;
    document.getElementById('recordsApproved').textContent = approved;
    document.getElementById('recordsVolume').textContent = `${(collectedMl / 1000).toFixed(1)} L`;
    document.getElementById('recordsDonors').textContent = donors.size;
  }

  function renderRecords() {
    if (loadFailed) return;
    const search = (recordsSearch?.value || '').trim().toLowerCase();
    const status = statusFilter?.value || 'all';
    kpiFilterButtons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.statusFilter === status));
    });
    const rangeDays = Number(rangeFilter?.value) || 0;
    const cutoff = rangeDays ? Date.now() - rangeDays * 24 * 60 * 60 * 1000 : 0;
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(tomorrowStart.getDate() + 1);

    const filteredRecords = records.filter((record) => {
      const recordStatus = normalizedStatus(record);
      const donor = profilesById[record.donor_id] || {};
      const bloodType = String(record.blood_type || donor.blood_type || '').toUpperCase();
      const recordCode = `ll-${String(record.id).slice(0, 4)}`.toLowerCase();
      const hospital = hospitalsById[record.hospital_id] || {};
      const recordDate = new Date(record.preferred_date || record.created_at || 0).getTime();

      if (status !== 'all' && recordStatus !== status) return false;
      if (selectedBlood !== 'all' && bloodType !== selectedBlood) return false;
      if (rangeFilter?.value === 'today' &&
        (recordDate < todayStart.getTime() || recordDate >= tomorrowStart.getTime())) return false;
      if (cutoff && (!Number.isFinite(recordDate) || recordDate < cutoff)) return false;
      if (search) {
        const searchable = [
          donor.full_name,
          donor.contact_number,
          donor.phone,
          recordCode,
          record.id,
          hospital.name
        ].join(' ').toLowerCase();
        if (!searchable.includes(search)) return false;
      }
      return true;
    });

    visibleRecords = filteredRecords;
    recordsCount.textContent = `Showing ${filteredRecords.length} of ${records.length} records`;
    recordsFooter.textContent = `Showing ${filteredRecords.length} of ${records.length} donation records`;

    if (filteredRecords.length === 0) {
      recordsBody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:32px;color:#64748B;">No donation records match the selected filters.</td></tr>';
      return;
    }

    recordsBody.innerHTML = filteredRecords.map((record) => {
      const donor = profilesById[record.donor_id] || {};
      const donorName = donor.full_name || 'Registered Donor';
      const initials = donorName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'D';
      const bloodType = String(record.blood_type || donor.blood_type || '—').toUpperCase();
      const status = normalizedStatus(record);
      const statusLabel = {
        pending: 'PENDING REVIEW',
        approved: 'APPROVED',
        completed: 'COMPLETED',
        rejected: 'REJECTED / DEFERRED',
        cancelled: 'CANCELLED'
      }[status] || status.toUpperCase();
      const statusClass = {
        pending: 'pill-amber',
        approved: 'pill-gray',
        completed: 'pill-green',
        rejected: 'pill-red',
        cancelled: 'pill-gray'
      }[status] || 'pill-gray';
      const recordCode = `#LL-${String(record.id).slice(0, 4).toUpperCase()}`;
      const hospitalName = hospitalsById[record.hospital_id]?.name || record.location || '—';
      const volume = status === 'completed' && Number(record.volume_ml) > 0
        ? `${Number(record.volume_ml)} mL`
        : status === 'completed' ? '450 mL' : '—';
      const action = status === 'pending' || status === 'approved'
        ? `<a class="btn btn-primary btn-sm" href="../pending-reviews/index.html?id=${encodeURIComponent(record.id)}">Review &amp; Verify</a>`
        : status === 'completed'
          ? `<button class="btn btn-light btn-sm" type="button" data-certificate-id="${escapeHtml(record.id)}"><span class="material-symbols-outlined">workspace_premium</span>View Certificate</button>`
          : '—';

      return `
        <tr class="${record.id === completedRecordId ? 'hl' : ''}" data-record-id="${escapeHtml(record.id)}">
          <td><b class="red">${escapeHtml(recordCode)}</b></td>
          <td><div class="person"><span class="ini">${escapeHtml(initials)}</span><div><b>${escapeHtml(donorName)}</b><small>${escapeHtml(donor.contact_number || donor.phone || 'Contact not provided')}</small></div></div></td>
          <td><span class="bloodtype">${escapeHtml(bloodType)}</span></td>
          <td><b>${escapeHtml(formatDate(record.preferred_date || record.created_at))}</b><small>${escapeHtml(record.slot_time ? `${record.slot_time} (Scheduled)` : status === 'completed' ? 'Donation completed' : 'Schedule not set')}</small></td>
          <td>${escapeHtml(hospitalName)}</td>
          <td><span class="pill ${statusClass}">${escapeHtml(statusLabel)}</span></td>
          <td>${escapeHtml(volume)}</td>
          <td><div class="btn-row">${action}</div></td>
        </tr>
      `;
    }).join('');

    recordsBody.querySelectorAll('[data-certificate-id]').forEach((button) => {
      button.addEventListener('click', () => {
        const record = records.find((item) => String(item.id) === button.dataset.certificateId);
        if (!record) {
          showToast('Could not find this donation record.', 'error');
          return;
        }

        try {
          const donor = profilesById[record.donor_id] || {};
          const facility = hospitalsById[record.hospital_id]?.name || record.location || '';
          openDonationCertificate(record, donor, facility);
        } catch (error) {
          showToast(error.message || 'Could not open the donation certificate.', 'error');
        }
      });
    });

    if (completedRecordId) {
      const completedRow = [...recordsBody.querySelectorAll('[data-record-id]')]
        .find((row) => row.dataset.recordId === completedRecordId);
      if (completedRow) completedRow.scrollIntoView({ block: 'center' });
    }
  }

  try {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) throw new Error(`Could not verify staff session: ${authError.message}`);
    if (!user) {
      window.location.href = '../../login/index.html';
      return;
    }

    const { data: staffProfile, error: profileError } = await supabase
      .from('profiles')
      .select('full_name, role, hospital_id')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) throw new Error(`Could not load staff profile: ${profileError.message}`);

    if (staffProfile?.role === 'staff') {
      if (!staffProfile.hospital_id) throw new Error('This staff account is not assigned to a facility.');
      hospitalId = staffProfile.hospital_id;
    }

    let recordsQuery = supabase
      .from('donation_records')
      .select('*')
      .order('created_at', { ascending: false });
    if (hospitalId) recordsQuery = recordsQuery.eq('hospital_id', hospitalId);

    const [recordsResult, profilesResult, hospitalsResult] = await Promise.all([
      recordsQuery,
      supabase.from('profiles').select('*'),
      supabase.from('hospitals').select('id, name')
    ]);

    if (recordsResult.error) throw new Error(`Could not load donation records: ${recordsResult.error.message}`);
    if (profilesResult.error) throw new Error(`Could not load donor profiles: ${profilesResult.error.message}`);
    if (hospitalsResult.error) throw new Error(`Could not load facilities: ${hospitalsResult.error.message}`);

    records = recordsResult.data || [];
    profilesById = Object.fromEntries((profilesResult.data || []).map((profile) => [profile.id, profile]));
    hospitalsById = Object.fromEntries((hospitalsResult.data || []).map((hospital) => [hospital.id, hospital]));

    const manualDonors = (profilesResult.data || [])
      .filter((profile) => {
        const role = String(profile.role || '').toLowerCase();
        return profile.id !== user.id && (!role || role === 'donor');
      })
      .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')));
    manualDonorSelect.innerHTML = '<option value="">Select a donor</option>' +
      manualDonors.map((donor) =>
        `<option value="${escapeHtml(donor.id)}">${escapeHtml(donor.full_name || 'Registered Donor')}${donor.contact_number ? ` — ${escapeHtml(donor.contact_number)}` : ''}</option>`
      ).join('');
    manualDate.value = localDateValue();

    if (completedRecordId) {
      statusFilter.value = 'completed';
    }
    updateStats();
    renderRecords();

    if (completedRecordId && records.some((record) => record.id === completedRecordId)) {
      showToast('Donation completed. The record is now in Donation Records.', 'success');
    }
  } catch (error) {
    console.error('Donation records page failed to load:', error);
    loadFailed = true;
    recordsBody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:32px;color:#B7131A;">${escapeHtml(error.message || 'Could not load donation records.')}</td></tr>`;
    recordsCount.textContent = 'Records unavailable';
    recordsFooter.textContent = 'Could not load donation records';
    showToast(error.message || 'Could not load donation records.', 'error');
  }

  recordsSearch.addEventListener('input', renderRecords);
  statusFilter.addEventListener('change', renderRecords);
  rangeFilter.addEventListener('change', renderRecords);
  kpiFilterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      statusFilter.value = statusFilter.value === button.dataset.statusFilter
        ? 'all'
        : button.dataset.statusFilter;
      renderRecords();
    });
  });
  bloodFilterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      bloodFilterButtons.forEach((item) => item.classList.toggle('active', item === button));
      selectedBlood = button.dataset.blood;
      renderRecords();
    });
  });

  printRosterButton.addEventListener('click', () => {
    rangeFilter.value = 'today';
    renderRecords();
    if (visibleRecords.length === 0) {
      showToast('There are no donation records for today with the current filters.', 'info');
      return;
    }
    window.print();
  });

  exportRecordsButton.addEventListener('click', () => {
    if (visibleRecords.length === 0) {
      showToast('There are no records to export with the current filters.', 'info');
      return;
    }

    const rows = [
      ['Record ID', 'Donor', 'Contact', 'Blood Type', 'Donation Date', 'Time Slot', 'Facility', 'Status', 'Volume (mL)'],
      ...visibleRecords.map((record) => {
        const donor = profilesById[record.donor_id] || {};
        const status = normalizedStatus(record);
        const volume = status === 'completed'
          ? Number(record.volume_ml) > 0 ? Number(record.volume_ml) : 450
          : '';
        return [
          `LL-${String(record.id).slice(0, 4).toUpperCase()}`,
          donor.full_name || 'Registered Donor',
          donor.contact_number || donor.phone || '',
          record.blood_type || donor.blood_type || '',
          record.preferred_date || '',
          record.slot_time || '',
          hospitalsById[record.hospital_id]?.name || record.location || '',
          status,
          volume
        ];
      })
    ];
    const csv = rows.map((row) =>
      row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')
    ).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lifeline-donation-records-${localDateValue()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`${visibleRecords.length} donation record${visibleRecords.length === 1 ? '' : 's'} exported.`, 'success');
  });

  newManualEntryButton.addEventListener('click', () => {
    if (!hospitalId) {
      showToast('This account must be assigned to a facility to create manual records.', 'error');
      return;
    }
    if (manualDonorSelect.options.length <= 1) {
      showToast('No registered donors are available for a manual entry.', 'error');
      return;
    }
    manualEntryDialog.showModal();
  });

  manualDonorSelect.addEventListener('change', () => {
    const donor = profilesById[manualDonorSelect.value];
    const bloodType = String(donor?.blood_type || '').toUpperCase();
    if ([...manualBloodType.options].some((option) => option.value === bloodType)) {
      manualBloodType.value = bloodType;
    }
  });

  document.getElementById('closeManualEntryBtn').addEventListener('click', () => manualEntryDialog.close());
  document.getElementById('cancelManualEntryBtn').addEventListener('click', () => manualEntryDialog.close());
  manualEntryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const donorId = manualDonorSelect.value;
    const donor = profilesById[donorId];
    if (!donor || !hospitalId) {
      showToast('Choose a registered donor and confirm the assigned facility.', 'error');
      return;
    }

    const saveButton = document.getElementById('saveManualEntryBtn');
    saveButton.disabled = true;
    try {
      const { data: record, error } = await supabase
        .from('donation_records')
        .insert([{
          donor_id: donorId,
          hospital_id: hospitalId,
          blood_type: manualBloodType.value,
          preferred_date: manualDate.value,
          slot_time: formatTime(document.getElementById('manualTime').value),
          volume_ml: Number(document.getElementById('manualVolume').value),
          status: document.getElementById('manualStatus').value
        }])
        .select()
        .single();

      if (error) throw new Error(`Could not save manual donation record: ${error.message}`);
      records = [record, ...records.filter((item) => item.id !== record.id)];
      updateStats();
      statusFilter.value = normalizedStatus(record);
      rangeFilter.value = 'all';
      recordsSearch.value = '';
      selectedBlood = 'all';
      bloodFilterButtons.forEach((button) => button.classList.toggle('active', button.dataset.blood === 'all'));
      renderRecords();
      manualEntryForm.reset();
      manualDate.value = localDateValue();
      manualEntryDialog.close();
      showToast('Manual donation record saved.', 'success');
    } catch (error) {
      console.error('Manual donation record failed:', error);
      showToast(error.message || 'Could not save the manual donation record.', 'error');
    } finally {
      saveButton.disabled = false;
    }
  });
});
