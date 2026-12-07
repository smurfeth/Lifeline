// js/staffPendingReviews.js - Live Staff Clinical Intake, Status Verification & EmailJS Alerts
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

const EMAILJS_PUBLIC_KEY = 'FIcsnHNaV5za5PTKt';
const EMAILJS_SERVICE_ID = 'service_ptlq86i';
const EMAILJS_STATUS_TEMPLATE_ID = 'YOUR_NEW_STATUS_TEMPLATE_ID'; // Replace with your EmailJS status template ID

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', async () => {
  if (window.emailjs) {
    emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
  }

  // 1. Verify active Supabase session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = '../../login/index.html';
    return;
  }

  const { data: staffProfile } = await supabase
    .from('profiles')
    .select('full_name, role, hospital_id')
    .eq('id', user.id)
    .maybeSingle();

  const staffDisplayName =
    staffProfile?.full_name || user.user_metadata?.full_name || user.email.split('@')[0];

  setText('navStaffName', staffDisplayName);
  document.querySelectorAll('.user-pill .user-name').forEach((el) => {
    if (!el.textContent || el.textContent.trim() === 'Loading...') {
      el.textContent = staffDisplayName;
    }
  });

  let allRecords = [];
  let profileMap = {};
  let hospitalMap = {};
  let selectedRecordId = new URLSearchParams(window.location.search).get('id') || null;
  let currentTab = 'all';

  // 2. Fetch live records, donor profiles, and hospitals from Supabase
  async function loadQueueData() {
    const container = document.getElementById('submissionsList');

    let recordsQuery = supabase
      .from('donation_records')
      .select('*')
      .order('created_at', { ascending: false });

    // Scope to assigned hospital if logged in as staff
    if (staffProfile?.role === 'staff' && staffProfile?.hospital_id) {
      recordsQuery = recordsQuery.eq('hospital_id', staffProfile.hospital_id);
    }

    const [recordsRes, hospitalsRes] = await Promise.all([
      recordsQuery,
      supabase.from('hospitals').select('*')
    ]);

    if (recordsRes.error) {
      console.error('Failed to load records:', recordsRes.error);
      showToast('Error loading clinical queue: ' + recordsRes.error.message, 'error');
      if (container) {
        container.innerHTML = `<div class="card pad" style="text-align:center;color:#BA1A1A;">Failed to load submissions: ${recordsRes.error.message}</div>`;
      }
      return;
    }

    allRecords = recordsRes.data || [];

    // Ensure deep-linked ?id=... record is loaded even if hospital_id was unset or differed
    if (selectedRecordId && !allRecords.some((r) => r.id === selectedRecordId)) {
      const { data: directRec, error: directErr } = await supabase
        .from('donation_records')
        .select('*')
        .eq('id', selectedRecordId)
        .maybeSingle();

      if (directErr) {
        console.warn('Direct record lookup failed:', directErr.message);
      } else if (directRec) {
        allRecords = [directRec, ...allRecords];
      }
    }

    // Fetch donor profiles (scoped by donor_ids in records so RLS never blocks a full-table scan)
    const donorIds = [...new Set(allRecords.map((r) => r.donor_id).filter(Boolean))];
    profileMap = {};
    if (donorIds.length > 0) {
      const profilesRes = await supabase
        .from('profiles')
        .select('*')
        .in('id', donorIds);

      if (profilesRes.error) {
        console.warn('Profiles lookup warning:', profilesRes.error.message);
      } else {
        (profilesRes.data || []).forEach((p) => {
          profileMap[p.id] = p;
        });
      }
    }

    hospitalMap = {};
    (hospitalsRes.data || []).forEach((h) => {
      hospitalMap[h.id] = h;
    });

    updateKPIs();
    renderQueue();
  }

  // 3. Update KPI Cards from real database counts
  function updateKPIs() {
    const pending = allRecords.filter(
      (r) => (r.status || '').trim().toLowerCase() === 'pending'
    );
    const approved = allRecords.filter(
      (r) => (r.status || '').trim().toLowerCase() === 'approved'
    );
    const completed = allRecords.filter(
      (r) => (r.status || '').trim().toLowerCase() === 'completed'
    );
    const urgent = [...pending, approved].filter((r) => {
      const donor = profileMap[r.donor_id] || {};
      const bt = (r.blood_type || donor.blood_type || '').toUpperCase();
      return bt === 'O-' || bt === 'AB-';
    });

    const totalMl = completed.reduce((total, record) => {
      const volume = Number(record.volume_ml);
      return total + (Number.isFinite(volume) && volume > 0 ? volume : 450);
    }, 0);

    setHtml('kpiPendingCount', `${pending.length} <small>donors</small>`);
    setHtml('kpiUrgentCount', `${urgent.length} <span class="pill pill-red">Urgent / O-</span>`);
    setHtml('kpiApprovedCount', `${approved.length} <small>cleared</small>`);
    setHtml('kpiDoneCount', `${completed.length} <small>donations</small>`);
    setText('kpiDoneVol', `${totalMl.toLocaleString()} mL collected`);
  }

  // Helper: map DB status to readable label & badge class
  function formatStatusBadge(rawStatus) {
    const st = (rawStatus || 'pending').trim().toLowerCase();
    if (st === 'completed') return { label: 'COMPLETED', cls: 'pill-green' };
    if (st === 'approved') return { label: 'APPROVED', cls: 'pill-green' };
    if (st === 'rejected' || st === 'cancelled') {
      return { label: st === 'rejected' ? 'REJECTED' : 'CANCELLED', cls: 'pill-red' };
    }
    return { label: 'PENDING REVIEW', cls: 'pill-amber' };
  }

  // 4. Render Submissions List
  function renderQueue() {
    const query = (
      document.getElementById('queueSearch')?.value ||
      document.getElementById('topSearchInput')?.value ||
      ''
    )
      .trim()
      .toLowerCase();

    const bloodFilter = document.getElementById('bloodFilter')?.value || 'all';
    const statusFilter = document.getElementById('statusFilter')?.value || 'all';

    const filtered = allRecords.filter((rec) => {
      const st = (rec.status || 'pending').trim().toLowerCase();
      const donor = profileMap[rec.donor_id] || {};
      const donorName = (donor.full_name || 'Registered Donor').toLowerCase();
      const bt = (rec.blood_type || donor.blood_type || '').toUpperCase();
      const recCode = `ll-${rec.id.slice(0, 4).toLowerCase()}`;

      // Keep a deep-linked record visible if it matches the URL ?id=...
      const isDeepLinked = selectedRecordId && rec.id === selectedRecordId;

      if (!isDeepLinked) {
        if (currentTab === 'pending' && st !== 'pending') return false;
        if (currentTab === 'approved' && st !== 'approved') return false;
        if (st === 'completed') return false;
        if (currentTab === 'all' && (st === 'cancelled' || st === 'rejected')) return false;
      }

      if (bloodFilter !== 'all' && bt !== bloodFilter) return false;
      if (statusFilter !== 'all' && st !== statusFilter) return false;

      if (query) {
        const phone = (donor.contact_number || donor.phone || '').toLowerCase();
        if (
          !donorName.includes(query) &&
          !recCode.includes(query) &&
          !phone.includes(query)
        ) {
          return false;
        }
      }

      return true;
    });

    setText('queueListBadge', String(filtered.length));

    const container = document.getElementById('submissionsList');
    if (!container) return;

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="card pad" style="text-align:center; color:#64748B;">
          No donor submissions found in the database for the selected filters.
        </div>
      `;
      clearDetailPanel();
      return;
    }

    if (!filtered.some((r) => String(r.id) === selectedRecordId)) {
      selectedRecordId = null;
    }

    container.innerHTML = filtered
      .map((rec) => {
        const donor = profileMap[rec.donor_id] || {};
        const donorName = donor.full_name || 'Registered Donor';
        const bt = (rec.blood_type || donor.blood_type || '-').toUpperCase();
        const recCode = `#LL-${rec.id.slice(0, 4).toUpperCase()}`;
        const hospName = hospitalMap[rec.hospital_id]?.name || 'Accredited Blood Bank';
        const isSelected = String(rec.id) === selectedRecordId;
        const isUrgent = bt === 'O-' || bt === 'AB-';
        const stInfo = formatStatusBadge(rec.status);

        return `
          <article class="submission ${isUrgent ? 'urgent' : ''} ${isSelected ? 'selected' : ''}" data-rec-id="${rec.id}">
            <div class="left">
              <div class="bgbox">${bt}<small>TYPE</small></div>
              <div>
                <b>${donorName}</b>
                <span class="pill">${recCode}</span>
                <span class="pill ${stInfo.cls}">${stInfo.label}</span>
                <div class="meta">
                  <span>Date: ${rec.preferred_date || 'N/A'}</span>
                  <span>Facility: ${hospName}</span>
                </div>
              </div>
            </div>
            <button class="btn btn-sm ${isSelected ? 'btn-primary' : 'btn-gray'}" type="button" data-select-id="${rec.id}">
              Review &gt;
            </button>
          </article>
        `;
      })
      .join('');

    container.querySelectorAll('[data-select-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const recordId = btn.getAttribute('data-select-id');
        const selectedRecord = filtered.find((record) => String(record.id) === recordId);
        if (!selectedRecord) return;

        selectedRecordId = String(selectedRecord.id);
        container.querySelectorAll('.submission').forEach((submission) => {
          submission.classList.toggle('selected', submission.dataset.recId === selectedRecordId);
        });
        populateDetail(selectedRecord);
        document.getElementById('detail')?.scrollIntoView({ block: 'start' });
      });
    });

    const activeRec = filtered.find((r) => String(r.id) === selectedRecordId);
    if (activeRec) populateDetail(activeRec);
    else clearDetailPanel();
  }

  function clearDetailPanel() {
    const detail = document.getElementById('detail');
    if (detail) detail.hidden = true;
    setText('detInitials', '--');
    setText('detName', 'No submission selected');
    setText('detBlood', '--');
    setText('detSubMeta', 'Adjust filters or wait for new donor submissions');
    setText('detIdBadge', 'ID: --');
    setText('detPhone', '-');
    setText('detEmail', '-');
    setText('detEmerName', '-');
    setText('detEmerPhone', '-');
  }

  // 5. Populate Right/Bottom Detail Panel with Real Donor & Record Data
  function populateDetail(rec) {
    const detail = document.getElementById('detail');
    if (detail) detail.hidden = false;

    const donor = profileMap[rec.donor_id] || {};
    const donorName = donor.full_name || 'Registered Donor';
    const initials = donorName
      .split(' ')
      .filter(Boolean)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    const bt = (rec.blood_type || donor.blood_type || '-').toUpperCase();
    const recCode = `#LL-${rec.id.slice(0, 4).toUpperCase()}`;
    const hospName = hospitalMap[rec.hospital_id]?.name || 'Accredited Blood Bank';
    const rawStatus = (rec.status || 'pending').trim().toLowerCase();

    setText('detInitials', initials || '--');
    setText('detName', donorName);
    setText('detBlood', bt);

    const appointmentDetails = [
      `Scheduled: ${rec.preferred_date || 'N/A'}`,
      rec.slot_time ? `Time slot: ${rec.slot_time}` : '',
      Number(rec.volume_ml) > 0 ? `Requested amount: ${Number(rec.volume_ml)} mL` : '',
      `Facility: ${hospName}`
    ].filter(Boolean);

    setText('detSubMeta', appointmentDetails.join(' • '));
    setText('detIdBadge', `Record ${recCode}`);

    const donorCompletedCount = allRecords.filter(
      (r) =>
        r.donor_id === rec.donor_id &&
        (r.status || '').trim().toLowerCase() === 'completed'
    ).length;

    setText(
      'detDonorBadge',
      `${donorCompletedCount} Completed Donation${donorCompletedCount === 1 ? '' : 's'}`
    );

    setText('detPhone', donor.contact_number || donor.phone || 'Not provided');
    setText('detEmail', 'Loading email...');
    setText('detEmerName', donor.emergency_contact || donor.emergency_contact_name || 'Not on file');
    setText('detEmerPhone', donor.address || donor.emergency_contact_phone || '-');

    if (rec.donor_id) {
      supabase.rpc('get_donor_email', { target_user_id: rec.donor_id }).then(({ data }) => {
        if (selectedRecordId === rec.id) {
          setText('detEmail', data || 'No email on file');
        }
      });
    }

    const statusSelect = document.getElementById('editDonationStatus');
    if (statusSelect) {
      statusSelect.value = ['pending', 'approved', 'completed', 'rejected'].includes(rawStatus)
        ? rawStatus
        : 'pending';
    }

    const volumeInput = document.getElementById('editBloodVolume');
    if (volumeInput) {
      const requestedVolume = Number(rec.volume_ml);
      volumeInput.value = [350, 450, 500].includes(requestedVolume)
        ? String(requestedVolume)
        : '450';
    }

    const stInfo = formatStatusBadge(rawStatus);
    const statusPill = document.getElementById('detStatusPill');
    if (statusPill) {
      statusPill.textContent = stInfo.label;
      statusPill.className = `pill ${stInfo.cls}`;
    }
  }

  // 6. Transactional EmailJS Alert Helper
  async function sendDonorStatusEmail(rec, donor, newStatus) {
    if (!window.emailjs || !rec?.donor_id) return;
    if (newStatus !== 'approved' && newStatus !== 'completed') return;
    if (!EMAILJS_STATUS_TEMPLATE_ID || EMAILJS_STATUS_TEMPLATE_ID === 'YOUR_NEW_STATUS_TEMPLATE_ID') {
      console.warn('EmailJS status template ID not configured yet.');
      return;
    }

    const { data: donorEmail, error: emailLookupError } = await supabase.rpc(
      'get_donor_email',
      { target_user_id: rec.donor_id }
    );

    if (emailLookupError || !donorEmail) {
      console.warn('Could not retrieve donor email from Auth:', emailLookupError);
      return;
    }

    const isApproved = newStatus === 'approved';
    const recCode = `#LL-${rec.id.slice(0, 4).toUpperCase()}`;
    const hospName = hospitalMap[rec.hospital_id]?.name || 'Accredited Blood Bank';
    const collectedMl = document.getElementById('editBloodVolume')?.value || '450';

    const templateParams = {
      donor_name: donor.full_name || 'Valued Donor',
      donor_email: donorEmail,
      record_code: recCode,
      hospital_name: hospName,
      blood_type: rec.blood_type || donor.blood_type || 'Not specified',
      scheduled_date: rec.preferred_date || 'Scheduled Appointment',
      status_label: isApproved ? 'Approved for Collection' : 'Donation Completed',
      status_message: isApproved
        ? 'Please arrive 15 minutes before your scheduled window and bring a valid government-issued photo ID.'
        : `${collectedMl} mL of blood has been recorded in your clinical history. Remember to stay hydrated and rest for the next 24 hours.`
    };

    try {
      await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_STATUS_TEMPLATE_ID, templateParams);
      showToast(`Email notification sent to ${donorEmail}.`, 'info');
    } catch (err) {
      console.warn('EmailJS status alert failed:', err);
    }
  }

  // 7. Persist Status Update to public.donation_records & Return to Queue View
  async function updateRecordStatus(newStatus) {
    if (!selectedRecordId) {
      showToast('Please select a donor submission first.', 'error');
      return;
    }

    const rec = allRecords.find((r) => r.id === selectedRecordId);
    const donor = profileMap[rec?.donor_id] || {};
    const donorName = donor.full_name || 'Donor';
    const selectedVolume = Number(document.getElementById('editBloodVolume')?.value);

    const updatePayload = {
      status: newStatus,
      ...(Number.isFinite(selectedVolume) && selectedVolume > 0 ? { volume_ml: selectedVolume } : {})
    };

    const { error } = await supabase
      .from('donation_records')
      .update(updatePayload)
      .eq('id', selectedRecordId);

    if (error) {
      console.error('Supabase status update error:', error);
      showToast('Failed to update record status: ' + error.message, 'error');
      return;
    }

    const labelMap = {
      pending: 'Pending Review',
      approved: 'Approved for Collection',
      completed: 'Completed (Unit Recorded)',
      rejected: 'Rejected / Deferred'
    };

    showToast(
      `${donorName}'s submission updated to ${labelMap[newStatus] || newStatus}.`,
      newStatus === 'rejected' ? 'info' : 'success'
    );

    if (rec && (newStatus === 'approved' || newStatus === 'completed')) {
      await sendDonorStatusEmail(rec, donor, newStatus);
    }

    setTimeout(() => {
      window.location.href = 'index.html';
    }, 1100);
  }

  // Wire Action Buttons
  document.getElementById('btnApproveSubmission')?.addEventListener('click', () => {
    updateRecordStatus('approved');
  });

  document.getElementById('btnMarkDone')?.addEventListener('click', () => {
    updateRecordStatus('completed');
  });

  document.getElementById('btnSaveClinical')?.addEventListener('click', () => {
    const chosenStatus = document.getElementById('editDonationStatus')?.value || 'pending';
    updateRecordStatus(chosenStatus);
  });

  document.getElementById('btnDefer')?.addEventListener('click', () => {
    updateRecordStatus('rejected');
  });

  document.getElementById('btnAutoFillVitals')?.addEventListener('click', (e) => {
    e.preventDefault();
    const bp = document.getElementById('editBp');
    const hb = document.getElementById('editHb');
    const wt = document.getElementById('editWeight');
    const tmp = document.getElementById('editTemp');
    if (bp) bp.value = '120/80';
    if (hb) hb.value = '14.0';
    if (wt) wt.value = '62';
    if (tmp) tmp.value = '36.6';
    showToast('Normal clinical baseline vitals populated.', 'info');
  });

  // Wire Volume Preset Chips
  document.querySelectorAll('.vol-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.vol-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      const volInput = document.getElementById('editBloodVolume');
      if (volInput) volInput.value = chip.dataset.vol;
    });
  });

  // Wire Filters & Tabs
  document.getElementById('queueSearch')?.addEventListener('input', renderQueue);
  document.getElementById('topSearchInput')?.addEventListener('input', renderQueue);
  document.getElementById('bloodFilter')?.addEventListener('change', renderQueue);
  document.getElementById('statusFilter')?.addEventListener('change', renderQueue);

  document.querySelectorAll('#donorTypeTabs .tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#donorTypeTabs .tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      currentTab = tab.dataset.tab;
      renderQueue();
    });
  });

  document.getElementById('btnSyncRegistry')?.addEventListener('click', async () => {
    await loadQueueData();
    showToast('Synced with live Supabase donor registry.', 'success');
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

  // Initial Load
  await loadQueueData();
});