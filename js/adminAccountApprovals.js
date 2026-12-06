import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

// =========================================================================
// SIDEBAR NAVIGATION
// =========================================================================
const body = document.body;
const menuBtn = document.getElementById('menuBtn');

function setSidebar(open) {
  body.classList.toggle('sidebar-open', open);
  menuBtn?.setAttribute('aria-expanded', String(open));
}

menuBtn?.addEventListener('click', () => setSidebar(!body.classList.contains('sidebar-open')));
document.getElementById('sidebarClose')?.addEventListener('click', () => setSidebar(false));
document.getElementById('overlay')?.addEventListener('click', () => setSidebar(false));

// =========================================================================
// CUSTOM LIFELINE DIALOG HELPERS (replaces browser confirm & prompt)
// =========================================================================
function showConfirmDialog({ title, message, confirmText = 'Confirm' }) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('lifelineDialogOverlay');
    const titleEl = document.getElementById('lifelineDialogTitle');
    const msgEl = document.getElementById('lifelineDialogMessage');
    const inputWrap = document.getElementById('lifelineDialogInputWrap');
    const okBtn = document.getElementById('lifelineDialogConfirm');
    const cancelBtn = document.getElementById('lifelineDialogCancel');

    titleEl.textContent = title;
    msgEl.textContent = message;
    inputWrap.style.display = 'none';
    okBtn.textContent = confirmText;
    overlay.style.display = 'flex';

    const close = (result) => {
      overlay.style.display = 'none';
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      overlay.onclick = null;
      resolve(result);
    };

    okBtn.onclick = () => close(true);
    cancelBtn.onclick = () => close(false);
    overlay.onclick = (e) => {
      if (e.target === overlay) close(false);
    };
  });
}

function showPromptDialog({ title, message, defaultValue = '', confirmText = 'Approve & Issue Code' }) {
  return new Promise((resolve) => {
    const overlay = document.getElementById('lifelineDialogOverlay');
    const titleEl = document.getElementById('lifelineDialogTitle');
    const msgEl = document.getElementById('lifelineDialogMessage');
    const inputWrap = document.getElementById('lifelineDialogInputWrap');
    const inputEl = document.getElementById('lifelineDialogInput');
    const okBtn = document.getElementById('lifelineDialogConfirm');
    const cancelBtn = document.getElementById('lifelineDialogCancel');

    titleEl.textContent = title;
    msgEl.textContent = message;
    inputWrap.style.display = 'block';
    inputEl.value = defaultValue;
    okBtn.textContent = confirmText;
    overlay.style.display = 'flex';

    setTimeout(() => {
      inputEl.focus();
      inputEl.select();
    }, 30);

    const close = (val) => {
      overlay.style.display = 'none';
      inputWrap.style.display = 'none';
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      inputEl.onkeydown = null;
      overlay.onclick = null;
      resolve(val);
    };

    okBtn.onclick = () => close(inputEl.value);
    cancelBtn.onclick = () => close(null);
    inputEl.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        close(inputEl.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close(null);
      }
    };
    overlay.onclick = (e) => {
      if (e.target === overlay) close(null);
    };
  });
}

// =========================================================================
// STAFF ACCOUNT APPROVALS & STAFF CODE ISSUANCE
// =========================================================================
const APPROVALS_KEY = 'lifeline_staff_approvals';
let supabaseStaffList = [];

function escapeHtml(val) {
  return String(val ?? '').replace(/[&<>'"]/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function normalizeStatus(raw) {
  const s = String(raw || 'Pending').trim().toLowerCase();
  if (s === 'approved') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  if (s === 'flagged') return 'Flagged';
  return 'Pending';
}

function generateStaffCode() {
  return 'LL-STF-' + Math.floor(1000 + Math.random() * 9000);
}

function getApprovals() {
  return [...supabaseStaffList];
}

function saveApprovals(list) {
  localStorage.setItem(APPROVALS_KEY, JSON.stringify(list));
}

function getStoredAccessToken() {
  const direct = localStorage.getItem('lifeline_token');
  if (direct) return direct;

  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('sb-') && k.endsWith('-auth-token')) {
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || '{}');
        if (parsed?.access_token) return parsed.access_token;
      } catch (_) {}
    }
  }
  return null;
}

function attachStoredAuthHeader() {
  const token = getStoredAccessToken();
  if (token && supabase?.rest?.headers) {
    supabase.rest.headers['Authorization'] = `Bearer ${token}`;
  }
  return Boolean(token);
}

async function loadStaffFromSupabase() {
  try {
    const hasToken = attachStoredAuthHeader();

    let { data: rows, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'staff')
      .order('created_at', { ascending: false });

    if (error && (error.code === 'PGRST301' || /jwt|401|expired/i.test(error.message || ''))) {
      localStorage.removeItem('lifeline_token');
      if (supabase?.rest?.headers) {
        delete supabase.rest.headers['Authorization'];
      }
      ({ data: rows, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('role', 'staff')
        .order('created_at', { ascending: false }));
    }

    console.log('Admin staff fetch result:', {
      count: rows?.length ?? 0,
      error,
      hasToken
    });

    if (error) {
      console.error('Supabase staff approvals fetch error:', error);
      showToast('Could not load staff accounts: ' + error.message, 'error', 'Supabase Error');
      return;
    }

    if (Array.isArray(rows)) {
      supabaseStaffList = rows.map((r) => {
        const status = normalizeStatus(r.status);
        return {
          id: r.id,
          name: r.full_name || 'Staff Applicant',
          email: r.email || r.contact_number || '-',
          phone: r.contact_number || '-',
          role: r.professional_role || r.role_title || 'Clinical Staff',
          facility: r.facility_name || r.address || 'Registered Facility',
          facilityCode: r.facility_code || '',
          staffCode: r.staff_code || '',
          docType: r.staff_code ? `Code: ${r.staff_code}` : 'PRC License / Staff ID',
          ocrStatus: r.staff_code ? 'Code Issued & Active' : 'Awaiting Admin Code',
          licenseNo: r.prc_number || r.prc_license || 'Pending Verification',
          validUntil: r.prc_expiry || 'N/A',
          submittedAt: r.created_at || new Date().toISOString(),
          submittedLabel: r.created_at
            ? new Date(r.created_at).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric'
              })
            : 'Recent',
          submittedSub: 'Supabase Profiles',
          status,
          urgent: false,
          flagged: status === 'Flagged',
          docDataUrl: r.document_url || ''
        };
      });
      saveApprovals(supabaseStaffList);
    }
  } catch (e) {
    console.warn('Supabase staff approvals fetch notice:', e);
  }
}

async function persistApprovalToSupabase(id, newStatus, staffCode = null) {
  attachStoredAuthHeader();

  const payload = {
    status: newStatus
  };
  if (staffCode) payload.staff_code = staffCode;

  const { error } = await supabase
    .from('profiles')
    .update(payload)
    .eq('id', id);

  if (error) {
    console.warn('Supabase profile update failed:', error);
    showToast('Database update failed: ' + error.message, 'error', 'Action Required');
    return false;
  }
  return true;
}

let currentTab = 'pending';
let isSelectMode = false;
let selectedIds = new Set();
let inspectingId = null;

const tbody = document.querySelector('.table.approvals tbody');
const filterSearch = document.querySelector('.filter-bar .search input');
const roleSelect = document.querySelector('select[aria-label="Role"]');
const eligSelect = document.querySelector('select[aria-label="Eligibility"]');
const dateSelect = document.querySelector('select[aria-label="Date range"]');
const exportBtn = document.getElementById('exportAuditBtn');
const tabBtns = document.querySelectorAll('.tabs.dark .tab');

if (eligSelect) {
  eligSelect.innerHTML = `
    <option value="all">Status: All</option>
    <option value="Pending">Pending Only</option>
    <option value="Flagged">Flagged ID</option>
    <option value="Approved">Approved</option>
    <option value="Rejected">Rejected</option>
  `;
}

// =========================================================================
// INSPECT CREDENTIALS MODAL
// =========================================================================
const inspectModal = document.createElement('div');
inspectModal.id = 'inspectModal';
inspectModal.style.cssText = 'display:none;position:fixed;inset:0;z-index:450;background:rgba(20,24,26,0.6);backdrop-filter:blur(4px);align-items:center;justify-content:center;padding:16px;';
inspectModal.innerHTML = `
  <div style="background:#fff;border-radius:16px;max-width:560px;width:100%;box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);overflow:hidden;">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:1px solid #EFE6E3;background:#FBF2EE;">
      <div>
        <h2 id="inspTitle" style="font-size:17px;font-weight:700;color:#1E1B19;">Inspect Staff Credentials &amp; Code</h2>
        <small id="inspSub" style="color:#5B403D;">PRC License &amp; Staff Approval Code Issuance</small>
      </div>
      <button type="button" id="closeInspectBtn" style="background:none;border:none;font-size:22px;cursor:pointer;color:#5B403D;">&times;</button>
    </div>
    <div style="padding:22px;display:flex;flex-direction:column;gap:14px;max-height:75vh;overflow-y:auto;">
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#F8FAFC;padding:12px;border-radius:10px;font-size:13px;">
        <div><small style="color:#64748B;display:block;">Full Name</small><b id="inspName">-</b></div>
        <div><small style="color:#64748B;display:block;">Role / Title</small><b id="inspRole">-</b></div>
        <div><small style="color:#64748B;display:block;">Contact / Email</small><b id="inspEmail">-</b></div>
        <div><small style="color:#64748B;display:block;">Facility Affiliation</small><b id="inspFacility">-</b></div>
        <div><small style="color:#64748B;display:block;">PRC License No.</small><b id="inspLicense">-</b></div>
        <div><small style="color:#64748B;display:block;">Staff Approval Code</small><b id="inspStaffCode" style="color:#B7131A;">Not Issued Yet</b></div>
      </div>
      <div id="inspDocBox" style="border:1px solid #E2E8F0;border-radius:12px;padding:14px;text-align:center;background:#FFFDFD;">
        <div id="inspDocPreview" style="margin-bottom:8px;"></div>
        <div id="inspOcr" style="font-size:12px;font-weight:600;color:#059669;"></div>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;padding:16px 22px;border-top:1px solid #EFE6E3;background:#FFFDFB;">
      <button type="button" class="btn btn-light" id="inspFlagBtn" style="color:#AD4936;">Request Re-upload</button>
      <button type="button" class="btn btn-light" id="inspRejectBtn" style="color:#BA1A1A;">Reject</button>
      <button type="button" class="btn btn-red" id="inspApproveBtn">Approve &amp; Issue Code</button>
    </div>
  </div>
`;
document.body.appendChild(inspectModal);

function closeInspectModal() {
  inspectModal.style.display = 'none';
  inspectingId = null;
}

document.getElementById('closeInspectBtn').addEventListener('click', closeInspectModal);
inspectModal.addEventListener('click', (e) => {
  if (e.target === inspectModal) closeInspectModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    setSidebar(false);
    closeInspectModal();
  }
});

function openInspectModal(id) {
  const item = getApprovals().find((a) => String(a.id) === String(id));
  if (!item) return;
  inspectingId = id;
  document.getElementById('inspName').textContent = item.name;
  document.getElementById('inspRole').textContent = item.role;
  document.getElementById('inspEmail').textContent = item.email;
  document.getElementById('inspFacility').textContent = item.facility;
  document.getElementById('inspLicense').textContent = item.licenseNo;
  document.getElementById('inspStaffCode').textContent = item.staffCode || 'Not Issued Yet';

  const docBox = document.getElementById('inspDocPreview');
  if (item.docDataUrl) {
    docBox.innerHTML = `<img src="${escapeHtml(item.docDataUrl)}" alt="Uploaded Credential" style="max-height:220px;margin:0 auto;border-radius:8px;border:1px solid #E2E8F0;">`;
  } else {
    docBox.innerHTML = `<div style="padding:20px;background:#F1F5F9;border-radius:8px;"><span class="material-symbols-outlined" style="font-size:40px;color:#546067;">badge</span><div style="font-size:13px;font-weight:600;margin-top:6px;">${escapeHtml(item.docType)}</div><small style="color:#64748B;">Digital verification record on file</small></div>`;
  }

  const ocrEl = document.getElementById('inspOcr');
  ocrEl.textContent = item.ocrStatus;
  ocrEl.style.color = item.flagged ? '#BA1A1A' : '#059669';
  inspectModal.style.display = 'flex';
}

async function updateApprovalStatus(id, newStatus, customCode = null) {
  const list = getApprovals();
  const idx = list.findIndex((a) => String(a.id) === String(id));
  if (idx < 0) return false;

  const applicantName = list[idx].name;
  let issuedCode = list[idx].staffCode || null;

  if (newStatus === 'Approved') {
    if (customCode) {
      issuedCode = customCode;
    } else {
      const suggested = issuedCode || generateStaffCode();
      const entered = await showPromptDialog({
        title: 'Issue Staff Approval Code',
        message: `Confirm or customize the staff access code for ${applicantName}:`,
        defaultValue: suggested,
        confirmText: 'Approve & Issue Code'
      });
      if (!entered || !entered.trim()) return false;
      issuedCode = entered.trim();
    }
    list[idx].staffCode = issuedCode;
    list[idx].docType = `Code: ${issuedCode}`;
    list[idx].ocrStatus = 'Code Issued & Active';
    list[idx].flagged = false;
    list[idx].approvedAt = new Date().toISOString();
  } else if (newStatus === 'Flagged') {
    list[idx].flagged = true;
    list[idx].ocrStatus = 'Re-upload Requested';
  }

  list[idx].status = newStatus;

  const savedOk = await persistApprovalToSupabase(id, newStatus, issuedCode);
  if (!savedOk) return false;

  saveApprovals(list);
  selectedIds.delete(String(id));
  await loadStaffFromSupabase();
  renderApprovals();

  if (newStatus === 'Approved') {
    showToast(`${applicantName} approved with code ${issuedCode}.`, 'success', 'Staff Approved');
  } else if (newStatus === 'Rejected') {
    showToast(`${applicantName}'s staff application has been rejected.`, 'info', 'Application Rejected');
  } else if (newStatus === 'Flagged') {
    showToast(`Re-upload request sent to ${applicantName}.`, 'info', 'Re-upload Requested');
  }
  return true;
}

document.getElementById('inspApproveBtn').addEventListener('click', async () => {
  if (!inspectingId) return;
  const targetId = inspectingId;
  closeInspectModal();
  await updateApprovalStatus(targetId, 'Approved');
});

document.getElementById('inspFlagBtn').addEventListener('click', async () => {
  if (!inspectingId) return;
  const targetId = inspectingId;
  closeInspectModal();
  await updateApprovalStatus(targetId, 'Flagged');
});

document.getElementById('inspRejectBtn').addEventListener('click', async () => {
  if (!inspectingId) return;
  const targetId = inspectingId;
  const item = getApprovals().find((a) => String(a.id) === String(targetId));
  closeInspectModal();
  const confirmed = await showConfirmDialog({
    title: 'Reject Staff Applicant?',
    message: `Are you sure you want to reject ${item?.name || 'this staff applicant'}?`,
    confirmText: 'Reject Applicant'
  });
  if (confirmed) {
    await updateApprovalStatus(targetId, 'Rejected');
  }
});

// =========================================================================
// RENDER TABLE & FILTERS
// =========================================================================
function renderApprovals() {
  const list = getApprovals();
  const pendingList = list.filter((a) => a.status === 'Pending' || a.status === 'Flagged');
  const urgentList = pendingList.filter((a) => a.urgent);
  const flaggedList = list.filter((a) => a.status === 'Flagged' || a.flagged);
  const approvedList = list.filter((a) => a.status === 'Approved');

  const kpiNums = document.querySelectorAll('.stats.three .kpi-value b');
  if (kpiNums.length >= 3) {
    kpiNums[0].textContent = pendingList.length;
    kpiNums[1].textContent = approvedList.length;
    kpiNums[2].textContent = flaggedList.length;
  }

  if (tabBtns.length >= 4) {
    tabBtns[0].textContent = `All Pending (${pendingList.length})`;
    tabBtns[1].innerHTML = `<span class="dot"></span>Urgent / Rare (${urgentList.length})`;
    tabBtns[2].textContent = `Flagged ID (${flaggedList.length})`;
    tabBtns[3].textContent = `Recently Approved (${approvedList.length})`;
  }

  const q = (filterSearch?.value || '').trim().toLowerCase();
  const roleVal = roleSelect ? roleSelect.value : 'Professional Role: All';
  const eligVal = eligSelect ? eligSelect.value : 'all';
  const dateVal = dateSelect ? dateSelect.value : 'all';
  const nowMs = Date.now();

  const filtered = list.filter((a) => {
    if (eligVal === 'all') {
      if (currentTab === 'pending' && a.status !== 'Pending' && a.status !== 'Flagged') return false;
      if (currentTab === 'urgent' && !(a.urgent && (a.status === 'Pending' || a.status === 'Flagged'))) return false;
      if (currentTab === 'flagged' && a.status !== 'Flagged' && !a.flagged) return false;
      if (currentTab === 'approved' && a.status !== 'Approved') return false;
    } else if (a.status !== eligVal) {
      return false;
    }

    if (roleVal !== 'Professional Role: All' && a.role !== roleVal) return false;

    if (dateVal === '7' || dateVal === '30') {
      const days = Number(dateVal);
      const subMs = new Date(a.submittedAt).getTime();
      if (!Number.isNaN(subMs) && nowMs - subMs > days * 86400000) return false;
    }

    if (
      q &&
      !(
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.facility.toLowerCase().includes(q) ||
        (a.staffCode || '').toLowerCase().includes(q) ||
        a.licenseNo.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q)
      )
    ) {
      return false;
    }
    return true;
  });

  const footSpan = document.querySelector('.table-foot span');
  if (footSpan) {
    footSpan.innerHTML = `Showing <b>${filtered.length}</b> of <b>${list.length}</b> staff account records`;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:36px;color:#546067;">No staff registrations match the current filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const initials = item.name
        .split(' ')
        .filter(Boolean)
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
      const isFlagged = item.status === 'Flagged' || item.flagged;
      const isApproved = item.status === 'Approved';
      const isRejected = item.status === 'Rejected';

      return `
        <tr class="${isFlagged ? 'flagged' : ''}">
          <td>
            <div class="acct">
              ${
                isSelectMode
                  ? `<input type="checkbox" class="inline-row-cb" data-id="${escapeHtml(item.id)}" ${
                      selectedIds.has(String(item.id)) ? 'checked' : ''
                    } style="width:16px;height:16px;accent-color:#B7131A;flex-shrink:0;cursor:pointer;" aria-label="Select ${escapeHtml(item.name)}">`
                  : ''
              }
              <span class="ini ${isFlagged ? 'red' : ''}">${escapeHtml(initials || 'ST')}</span>
              <div>
                <b>${escapeHtml(item.name)}</b>
                <small>&bull; ${escapeHtml(item.email)}</small>
                <small>${escapeHtml(item.phone)} &bull; ${escapeHtml(item.role)}</small>
              </div>
            </div>
          </td>
          <td><span class="fac">${escapeHtml(item.facility)}</span></td>
          <td>
            <div class="doc ${isFlagged ? 'bad' : ''}">
              <span class="doc-thumb"><span class="material-symbols-outlined">${isFlagged ? 'broken_image' : 'badge'}</span></span>
              <div>
                <b>${escapeHtml(item.staffCode ? `Staff Code: ${item.staffCode}` : item.docType)}</b>
                <span class="ocr ${isFlagged ? 'bad' : ''}"><span class="material-symbols-outlined">${
                  isFlagged ? 'error' : 'verified'
                }</span> ${escapeHtml(item.ocrStatus)}</span>
                <a href="#" data-inspect-id="${escapeHtml(item.id)}">${isFlagged ? 'Re-Apply / Inspect' : 'Inspect'}</a>
              </div>
            </div>
          </td>
          <td>
            <span class="lic ${isFlagged ? 'bad' : ''}"><i></i>${escapeHtml(item.licenseNo)}</span>
            <small>Valid Until: ${escapeHtml(item.validUntil || 'N/A')}</small>
          </td>
          <td>
            <b style="font-size:11px;font-weight:500">${escapeHtml(item.submittedLabel)}</b>
            <small>${escapeHtml(item.submittedSub)}</small>
          </td>
          <td>
            <div class="btn-row">
              ${
                isApproved
                  ? `<span class="pill" style="background:#D1FAE5;color:#065F46;font-weight:600;">Approved${
                      item.staffCode ? ` (${escapeHtml(item.staffCode)})` : ''
                    }</span><button class="btn btn-light" type="button" data-inspect-id="${escapeHtml(item.id)}">Inspect</button>`
                  : isRejected
                  ? `<span class="pill pill-red">Rejected</span><button class="btn btn-light" type="button" data-inspect-id="${escapeHtml(item.id)}">Inspect</button>`
                  : isFlagged
                  ? `<button class="btn btn-light" type="button" style="color:#AD4936" data-flag-id="${escapeHtml(item.id)}">Request Re-upload</button><button class="btn btn-light" type="button" style="color:#AD4936" data-inspect-id="${escapeHtml(item.id)}">Inspect</button>`
                  : `<button class="btn btn-red" type="button" data-approve-id="${escapeHtml(item.id)}">Approve &amp; Issue Code</button><button class="btn btn-icon" type="button" aria-label="View documents" data-inspect-id="${escapeHtml(item.id)}"><span class="material-symbols-outlined">visibility</span></button><button class="btn btn-icon" type="button" aria-label="Reject" data-reject-id="${escapeHtml(item.id)}" data-reject-name="${escapeHtml(item.name)}"><span class="material-symbols-outlined">close</span></button>`
              }
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-inspect-id]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      openInspectModal(el.getAttribute('data-inspect-id'));
    });
  });

  tbody.querySelectorAll('[data-approve-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateApprovalStatus(btn.getAttribute('data-approve-id'), 'Approved');
    });
  });

  tbody.querySelectorAll('[data-flag-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateApprovalStatus(btn.getAttribute('data-flag-id'), 'Flagged');
    });
  });

  tbody.querySelectorAll('[data-reject-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-reject-id');
      const targetName = btn.getAttribute('data-reject-name') || 'this staff applicant';
      const confirmed = await showConfirmDialog({
        title: 'Reject Staff Applicant?',
        message: `Are you sure you want to reject ${targetName}?`,
        confirmText: 'Reject Applicant'
      });
      if (confirmed) {
        await updateApprovalStatus(targetId, 'Rejected');
      }
    });
  });

  if (isSelectMode) {
    tbody.querySelectorAll('.inline-row-cb').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedIds.add(cb.dataset.id);
        else selectedIds.delete(cb.dataset.id);
        updateInlineBulkUI();
      });
    });
  }
}

// =========================================================================
// BULK SELECTION & EXPORT
// =========================================================================
function updateInlineBulkUI() {
  const bulkBar = document.getElementById('inlineBulkBar');
  const selectAll = document.getElementById('inlineSelectAll');
  const toggleBtn = document.getElementById('openBulkModalBtn');
  const countEl = document.getElementById('inlineSelectedCount');

  if (bulkBar) bulkBar.style.display = isSelectMode ? 'flex' : 'none';
  if (selectAll) selectAll.style.display = isSelectMode ? 'inline-block' : 'none';
  if (countEl) countEl.textContent = `${selectedIds.size} account${selectedIds.size === 1 ? '' : 's'} selected`;
  if (toggleBtn) {
    toggleBtn.innerHTML = isSelectMode
      ? `<span class="material-symbols-outlined" style="font-size:16px;">close</span> Done Selecting`
      : `<span class="material-symbols-outlined" style="font-size:16px;">checklist</span> Select Multiple`;
  }
}

const tabMap = ['pending', 'urgent', 'flagged', 'approved'];
const tabIdxByName = { pending: 0, urgent: 1, flagged: 2, approved: 3 };

function syncActiveTabUI() {
  tabBtns.forEach((b) => b.classList.remove('active'));
  const activeBtn = tabBtns[tabIdxByName[currentTab] ?? 0];
  activeBtn?.classList.add('active');
}

tabBtns.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    currentTab = tabMap[idx] || 'pending';
    if (eligSelect) eligSelect.value = 'all';
    syncActiveTabUI();
    renderApprovals();
  });
});

eligSelect?.addEventListener('change', () => {
  if (eligSelect.value === 'Approved') currentTab = 'approved';
  else if (eligSelect.value === 'Flagged') currentTab = 'flagged';
  else if (eligSelect.value === 'Pending') currentTab = 'pending';
  syncActiveTabUI();
  renderApprovals();
});

filterSearch?.addEventListener('input', renderApprovals);
[roleSelect, dateSelect].forEach((sel) => sel?.addEventListener('change', renderApprovals));

document.getElementById('openBulkModalBtn')?.addEventListener('click', () => {
  isSelectMode = !isSelectMode;
  selectedIds.clear();
  const sa = document.getElementById('inlineSelectAll');
  if (sa) sa.checked = false;
  updateInlineBulkUI();
  renderApprovals();
});

document.getElementById('inlineCancelBulk')?.addEventListener('click', () => {
  isSelectMode = false;
  selectedIds.clear();
  const sa = document.getElementById('inlineSelectAll');
  if (sa) sa.checked = false;
  updateInlineBulkUI();
  renderApprovals();
});

document.getElementById('inlineSelectAll')?.addEventListener('change', (e) => {
  const checked = e.target.checked;
  tbody.querySelectorAll('.inline-row-cb').forEach((cb) => {
    cb.checked = checked;
    if (checked) selectedIds.add(cb.dataset.id);
    else selectedIds.delete(cb.dataset.id);
  });
  updateInlineBulkUI();
});

async function applyBulkStatus(newStatus) {
  if (selectedIds.size === 0) {
    showToast('Please select at least one staff account first.', 'error', 'Action Required');
    return;
  }
  const isApproving = newStatus === 'Approved';
  const confirmed = await showConfirmDialog({
    title: isApproving ? 'Approve Selected Accounts?' : 'Decline Selected Accounts?',
    message: `Are you sure you want to ${isApproving ? 'approve and issue codes to' : 'decline'} ${selectedIds.size} selected staff account(s)?`,
    confirmText: isApproving ? 'Approve & Issue Codes' : 'Decline Selected'
  });
  if (!confirmed) return;

  const list = getApprovals();
  const totalSelected = selectedIds.size;

  for (const a of list) {
    if (selectedIds.has(String(a.id))) {
      const code = isApproving ? a.staffCode || generateStaffCode() : null;
      a.status = newStatus;
      a.flagged = false;
      if (code) {
        a.staffCode = code;
        a.approvedAt = new Date().toISOString();
      }
      await persistApprovalToSupabase(a.id, newStatus, code);
    }
  }

  saveApprovals(list);
  isSelectMode = false;
  selectedIds.clear();
  const sa = document.getElementById('inlineSelectAll');
  if (sa) sa.checked = false;
  updateInlineBulkUI();
  await loadStaffFromSupabase();
  renderApprovals();

  showToast(
    `${totalSelected} staff account${totalSelected === 1 ? '' : 's'} ${isApproving ? 'approved with issued codes' : 'declined'}.`,
    isApproving ? 'success' : 'info',
    isApproving ? 'Bulk Approval Complete' : 'Bulk Decline Complete'
  );
}

document.getElementById('inlineApproveBulk')?.addEventListener('click', () => applyBulkStatus('Approved'));
document.getElementById('inlineDeclineBulk')?.addEventListener('click', () => applyBulkStatus('Rejected'));

exportBtn?.addEventListener('click', () => {
  const list = getApprovals();
  const headers = ['ID', 'Name', 'Email', 'Role', 'Facility', 'StaffCode', 'LicenseNo', 'Status', 'SubmittedAt'];
  const rows = list.map((a) =>
    [a.id, a.name, a.email, a.role, a.facility, a.staffCode || '', a.licenseNo, a.status, a.submittedLabel]
      .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
      .join(',')
  );
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `lifeline-staff-approvals-${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  showToast('Audit log CSV exported.', 'success', 'Export Complete');
});

// =========================================================================
// INITIALIZE ON LOAD
// =========================================================================
async function initAdminApprovals() {
  const logoutLink = document.querySelector('.nav-item.logout');
  if (logoutLink && !logoutLink.dataset.bound) {
    logoutLink.dataset.bound = 'true';
    logoutLink.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof signOutUser === 'function') signOutUser();
      else window.location.href = '../../login/index.html';
    });
  }

  await loadStaffFromSupabase();
  renderApprovals();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAdminApprovals);
} else {
  initAdminApprovals();
}