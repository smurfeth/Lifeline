// Supabase Client Configuration for Lifeline
// Direct REST API integration — works with all Supabase keys (including sb_publishable_)

const SUPABASE_URL = 'https://bnytmuwgutotekaaylig.supabase.co';
const SUPABASE_KEY = 'sb_publishable_c5fAj53uud1ud8WFRY_fxg_WOvW2kI1';

/**
 * Common headers for Supabase API requests
 */
function getHeaders(token = null) {
  const headers = {
    'apikey': SUPABASE_KEY,
    'Content-Type': 'application/json'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

// -------------------------------------------------------------
// Session & Profile Data Management
// (Authentication sign-in and sign-up are handled directly in page scripts)
// -------------------------------------------------------------

/**
 * Sign Out
 */
async function signOutUser() {
  const token = localStorage.getItem('lifeline_token');
  if (token) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: 'POST',
        headers: getHeaders(token)
      });
    } catch (e) {
      console.warn('Logout request failed:', e);
    }
  }
  localStorage.removeItem('lifeline_token');
  localStorage.removeItem('lifeline_session');
  localStorage.removeItem('lifeline_user');
  localStorage.removeItem('lifeline_role');
  window.location.href = '../../login/index.html';
}

/**
 * Get current session user
 */
function getCurrentUser() {
  const user = localStorage.getItem('lifeline_user');
  return user ? JSON.parse(user) : null;
}

/**
 * Compute official Lifeline Donor Badge tier & analytics from successful donations count
 */
function getDonorBadgeInfo(count) {
  const n = Number(count) || 0;
  if (n >= 26) {
    return {
      tier: 'Diamond Donor',
      tierSub: `${n} successful donations completed (Highest Tier)`,
      nextTarget: n,
      progressLabel: `${n} / 26+`,
      percent: 100,
      badgeBg: '#EDE9FE',
      badgeColor: '#6D28D9'
    };
  }
  if (n >= 13) {
    return {
      tier: 'Platinum Donor',
      tierSub: `${n}/26 successful donations toward Diamond Donor`,
      nextTarget: 26,
      progressLabel: `${n} / 26`,
      percent: Math.round((n / 26) * 100),
      badgeBg: '#E0F2FE',
      badgeColor: '#0369A1'
    };
  }
  if (n >= 7) {
    return {
      tier: 'Gold Donor',
      tierSub: `${n}/13 successful donations toward Platinum Donor`,
      nextTarget: 13,
      progressLabel: `${n} / 13`,
      percent: Math.round((n / 13) * 100),
      badgeBg: '#FEF3C7',
      badgeColor: '#B45309'
    };
  }
  if (n >= 4) {
    return {
      tier: 'Silver Donor',
      tierSub: `${n}/7 successful donations toward Gold Donor`,
      nextTarget: 7,
      progressLabel: `${n} / 7`,
      percent: Math.round((n / 7) * 100),
      badgeBg: '#F1F5F9',
      badgeColor: '#475569'
    };
  }
  if (n >= 1) {
    return {
      tier: 'Bronze Donor',
      tierSub: `${n}/4 successful donations toward Silver Donor`,
      nextTarget: 4,
      progressLabel: `${n} / 4`,
      percent: Math.round((n / 4) * 100),
      badgeBg: '#FFEDD5',
      badgeColor: '#9A3412'
    };
  }
  return {
    tier: 'New Voluntary Donor',
    tierSub: '0/1 successful donations toward Bronze Donor',
    nextTarget: 1,
    progressLabel: '0 / 1',
    percent: 0,
    badgeBg: '#F3F4F6',
    badgeColor: '#6B7280'
  };
}

/**
 * Helper to read donation date from `preferred_date` first, with fallbacks
 */
function getDonationDateValue(record) {
  return record?.preferred_date || record?.scheduled_date || record?.donation_date || record?.created_at || null;
}

/**
 * Get full donor profile directly from Supabase database
 */
async function getDonorProfile() {
  const user = getCurrentUser();
  if (!user) return null;

  const metadata = user.user_metadata || {};

  // Calculate age from dob if present
  let ageString = '—';
  if (metadata.dob) {
    const birthYear = new Date(metadata.dob).getFullYear();
    const thisYear = new Date().getFullYear();
    const age = thisYear - birthYear;
    ageString = `${metadata.dob} (${age} years)`;
  }

  // 1. Fetch user's donation history from Supabase database & local records (strictly scoped to this user.id)
  const rawLocalDonations = JSON.parse(localStorage.getItem('lifeline_donations') || '[]');
  let allDonations = rawLocalDonations.filter(d => d.donor_id && d.donor_id === user.id);
  const token = localStorage.getItem('lifeline_token');

  if (token && user.id) {
    try {
      const dRes = await fetch(`${SUPABASE_URL}/rest/v1/donation_records?donor_id=eq.${user.id}&order=preferred_date.desc`, {
        headers: getHeaders(token)
      });
      if (dRes.ok) {
        const dbRecords = await dRes.json();
        if (Array.isArray(dbRecords)) {
          // Prefer authoritative Supabase records and merge any unsynced local records for this user
          const seen = new Set(dbRecords.map(r => r.id || r.record_code));
          const unsyncedLocal = allDonations.filter(d => !seen.has(d.id || d.record_code));
          allDonations = [...dbRecords, ...unsyncedLocal];
        }
      } else {
        console.warn('Could not fetch donation records from Supabase:', dRes.status, await dRes.text());
      }
    } catch (e) {
      console.warn('Could not fetch donation records from Supabase:', e);
    }
  }

  // Filter completed donations (done donating) and pending reviews
  const completedDonations = allDonations.filter(d =>
    d.status && (d.status.toLowerCase() === 'completed' || d.status.toLowerCase() === 'done')
  );
  const pendingDonations = allDonations.filter(d =>
    d.status && d.status.toLowerCase().includes('pending')
  );

  const totalDonationsCount = completedDonations.length;
  const pendingDonationsCount = pendingDonations.length;
  const totalMl = completedDonations.reduce((sum, d) => {
    const ml = d.volume_ml ?? d.blood_collected_ml;
    if (ml !== undefined && ml !== null) {
      return sum + (Number(ml) || 0);
    }
    const match = (d.notes || '').match(/Collected:\s*(\d+)\s*mL/i);
    return sum + (match ? parseInt(match[1], 10) : 450);
  }, 0);
  const livesImpacted = totalDonationsCount * 3;

  // 2. Calculate Medical Donation Eligibility (56 days / 8 weeks FDA & Red Cross interval)
  const DONATION_INTERVAL_DAYS = 56;
  let daysRemaining = 0;
  let nextEligibleDate = 'Eligible Today';
  let nextEligibleSub = 'Immediate Clearance';
  let isEligibleToday = true;

  if (completedDonations.length > 0) {
    // Sort latest completed donation date first
    const sortedCompleted = [...completedDonations].sort((a, b) => {
      const dateA = new Date(getDonationDateValue(a) || 0);
      const dateB = new Date(getDonationDateValue(b) || 0);
      return dateB - dateA;
    });

    const latest = sortedCompleted[0];
    const latestDate = new Date(getDonationDateValue(latest) || new Date());

    // Add 56 days to the latest donation date
    const targetDate = new Date(latestDate.getTime() + DONATION_INTERVAL_DAYS * 24 * 60 * 60 * 1000);
    const today = new Date();

    // Normalize to midnight
    const targetMidnight = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const diffTime = targetMidnight - todayMidnight;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays > 0) {
      daysRemaining = diffDays;
      isEligibleToday = false;
      nextEligibleDate = targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      nextEligibleSub = `${daysRemaining} days remaining`;
    } else {
      daysRemaining = 0;
      isEligibleToday = true;
      nextEligibleDate = 'Eligible Today';
      nextEligibleSub = '56-day cycle complete';
    }
  }

  const badgeInfo = getDonorBadgeInfo(totalDonationsCount);
  const tier = badgeInfo.tier;
  const tierSub = badgeInfo.tierSub;

  // Determine full name and first name cleanly
  const rawFullName = metadata.full_name || `${metadata.first_name || ''} ${metadata.last_name || ''}`.trim() || user.email || 'Donor';
  const nameParts = rawFullName.split(' ');
  const cleanFirstName = nameParts[0] || 'Donor';

  let profile = {
    id: user.id,
    email: user.email || '',
    firstName: metadata.first_name || cleanFirstName,
    lastName: metadata.last_name || (nameParts.slice(1).join(' ') || ''),
    fullName: rawFullName,
    bloodType: metadata.blood_group || metadata.blood_type || 'O+',
    phone: metadata.phone || metadata.contact_number || '—',
    address: metadata.address || '—',
    dob: metadata.dob || '—',
    dobAge: ageString,
    sex: metadata.biological_sex || metadata.sex || '—',
    weight: metadata.weight || '—',
    donorId: `DN-${(user.id || '').replace(/[^0-9]/g, '').slice(0, 5) || '58715'}`,
    emergencyName: metadata.emergency_contact || metadata.emergency_name || 'None designated',
    emergencyRel: metadata.emergency_rel || '—',
    emergencyPhone: metadata.emergency_phone || '—',
    totalDonations: totalDonationsCount,
    pendingDonations: pendingDonationsCount,
    totalMl: totalMl,
    livesImpacted: livesImpacted,
    tier: tier,
    tierSub: tierSub,
    tierProgressLabel: badgeInfo.progressLabel,
    tierPercent: badgeInfo.percent,
    badgeBg: badgeInfo.badgeBg,
    badgeColor: badgeInfo.badgeColor,
    nextEligibleDate: nextEligibleDate,
    nextEligibleSub: nextEligibleSub,
    daysRemaining: daysRemaining,
    isEligibleToday: isEligibleToday,
    hemoglobin: metadata.clinical_hemoglobin || 'Pending phlebotomy screening',
    bp: metadata.clinical_bp || 'Pending intake',
    pulse: metadata.clinical_pulse || 'Pending intake',
    deferral: metadata.clinical_deferral || 'Cleared for Screening'
  };

  // Fetch real data from public.profiles database table
  if (token && user.id) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=*`, {
        headers: getHeaders(token)
      });
      if (res.ok) {
        const rows = await res.json();
        if (rows && rows.length > 0) {
          const row = rows[0];
          if (row.full_name) {
            profile.fullName = row.full_name;
            profile.firstName = row.full_name.trim().split(' ')[0] || row.full_name;
          }
          if (row.contact_number) profile.phone = row.contact_number;
          if (row.address) profile.address = row.address;
          if (row.dob) {
            profile.dob = row.dob;
            const bYear = new Date(row.dob).getFullYear();
            const age = new Date().getFullYear() - bYear;
            profile.dobAge = `${row.dob} (${age} years)`;
          }
          if (row.biological_sex) profile.sex = row.biological_sex;
          if (row.emergency_contact) profile.emergencyName = row.emergency_contact;
          if (row.blood_group) profile.bloodType = row.blood_group;
        }
      }
    } catch (e) {
      console.warn('Could not query public.profiles:', e);
    }
  }

  return profile;
}

/**
 * Update Donor profile data (for user-editable fields)
 */
async function updateDonorProfile(updates) {
  const token = localStorage.getItem('lifeline_token');
  const user = getCurrentUser();
  if (!user) return { error: { message: 'Not logged in' } };

  // 1. Update in-memory user_metadata
  const newMetadata = Object.assign({}, user.user_metadata || {}, updates);
  user.user_metadata = newMetadata;
  localStorage.setItem('lifeline_user', JSON.stringify(user));

  // 2. Persist to Supabase Auth API
  if (token) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: 'PUT',
        headers: getHeaders(token),
        body: JSON.stringify({ data: newMetadata })
      });
    } catch (err) {
      console.warn('Supabase Auth update error (persisted locally):', err);
    }

    // 3. Persist to public.profiles matching your exact table columns:
    // (full_name, contact_number, address, emergency_contact, dob, biological_sex, blood_group)
    const profilePayload = {};
    if (updates.full_name) profilePayload.full_name = updates.full_name;
    if (updates.contact_number || updates.phone) profilePayload.contact_number = updates.contact_number || updates.phone;
    if (updates.address) profilePayload.address = updates.address;
    if (updates.dob) profilePayload.dob = updates.dob;
    if (updates.biological_sex || updates.sex) profilePayload.biological_sex = updates.biological_sex || updates.sex;
    if (updates.emergency_contact || updates.emergency_name) profilePayload.emergency_contact = updates.emergency_contact || updates.emergency_name;
    if (updates.blood_group || updates.blood_type) profilePayload.blood_group = updates.blood_group || updates.blood_type;

    if (Object.keys(profilePayload).length > 0) {
      try {
        await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}`, {
          method: 'PATCH',
          headers: getHeaders(token),
          body: JSON.stringify(profilePayload)
        });
      } catch (profileErr) {
        console.warn('Profiles table PATCH error:', profileErr);
      }
    }
  }

  return { success: true };
}

/**
 * Automatically populates all common donor UI elements on the current page
 */
async function populateDonorUI() {
  const profile = await getDonorProfile();
  if (!profile) return null;

  // 1. Topbar user pill
  document.querySelectorAll('.user-name').forEach(el => el.textContent = profile.fullName);
  document.querySelectorAll('.user-type').forEach(el => el.textContent = `Blood Type ${profile.bloodType}`);

  // 2. Welcome greetings
  const welcomeH1 = document.querySelector('.welcome h1');
  if (welcomeH1) {
    welcomeH1.innerHTML = `Welcome back, <span class="red">${profile.firstName}!</span>`;
  }

  // 3. Welcome meta / Donor ID
  const welcomeId = document.querySelector('.welcome-id');
  if (welcomeId) {
    welcomeId.textContent = `• ID #${profile.donorId}`;
  }

  // 4. Welcome eligibility text (56-day medical interval countdown)
  const welcomeP = document.querySelector('.welcome p');
  if (welcomeP) {
    if (profile.isEligibleToday) {
      welcomeP.innerHTML = `You are eligible to donate today! Your commitment sustains real lives.`;
    } else {
      welcomeP.innerHTML = `You are eligible to donate again in <span class="red">${profile.daysRemaining} days</span> (${profile.nextEligibleDate}). Your commitment sustains real lives.`;
    }
  }

  // 5. Blood category badge / stats
  const statBigB = document.querySelector('.stat-big.red b, .stat-big b');
  if (statBigB) {
    statBigB.textContent = profile.bloodType;
  }
  const statBigSmall = document.querySelector('.stat-big.red small, .stat-big small');
  if (statBigSmall) {
    statBigSmall.textContent = profile.bloodType.includes('-') ? 'Negative' : 'Positive';
  }

  return profile;
}

/**
 * Submit a new donation appointment / record to public.donation_records
 */
async function submitDonationRecord(record) {
  const token = localStorage.getItem('lifeline_token');
  const user = getCurrentUser();
  const preferredDate = record.preferredDate || record.scheduledDate || new Date().toISOString().split('T')[0];

  const dbPayload = {
    donor_id: user?.id,
    blood_type: record.bloodType || 'O+',
    preferred_date: preferredDate,
    slot_time: record.slotTime || '10:00 AM',
    notes: record.notes || null,
    status: 'pending'
  };
  if (record.hospitalId || record.hospital_id) {
    dbPayload.hospital_id = record.hospitalId || record.hospital_id;
  }
  if (record.driveId || record.drive_id) {
    dbPayload.drive_id = record.driveId || record.drive_id;
  }
  if (record.volumeMl !== undefined && record.volumeMl !== null) {
    dbPayload.volume_ml = Number(record.volumeMl);
  }

  if (token) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/donation_records`, {
        method: 'POST',
        headers: Object.assign({}, getHeaders(token), { 'Prefer': 'return=representation' }),
        body: JSON.stringify(dbPayload)
      });
      const data = await res.json();
      if (res.ok) {
        const inserted = Array.isArray(data) ? data[0] : data;
        return { data: inserted, error: null };
      }
      console.warn('Supabase donation_records insert rejected:', res.status, data);
    } catch (err) {
      console.warn('Supabase donation_records insert error:', err);
    }
  }

  // Fallback local record if offline or unauthenticated
  const localRecord = Object.assign({
    id: 'local-' + Date.now(),
    facility_name: record.facilityName || 'Partner Blood Bank',
    created_at: new Date().toISOString()
  }, dbPayload);

  const existing = JSON.parse(localStorage.getItem('lifeline_donations') || '[]');
  existing.unshift(localRecord);
  localStorage.setItem('lifeline_donations', JSON.stringify(existing));

  return { data: localRecord, error: null };
}

/**
 * Change user password in Supabase
 * @param {string} newPassword
 * @returns {Promise<{success, error}>}
 */
async function changeUserPassword(newPassword) {
  const token = localStorage.getItem('lifeline_token');
  if (!token) return { error: { message: 'Not authenticated. Please log in again.' } };

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: getHeaders(token),
      body: JSON.stringify({ password: newPassword })
    });

    const data = await res.json();
    if (!res.ok) {
      return { error: { message: data.message || data.error_description || 'Failed to update password.' } };
    }

    localStorage.setItem('lifeline_pwd_changed', 'Changed just now');
    return { success: true, data };
  } catch (err) {
    console.error('Password change error:', err);
    return { error: { message: err.message || 'Network error updating password.' } };
  }
}

/**
 * Toggle Two-Factor Authentication state
 */
async function toggleTwoFactor(enable) {
  const token = localStorage.getItem('lifeline_token');
  const user = getCurrentUser();
  if (!user) return { error: { message: 'Not logged in' } };

  const newMetadata = Object.assign({}, user.user_metadata || {}, { two_factor_enabled: enable });
  user.user_metadata = newMetadata;
  localStorage.setItem('lifeline_user', JSON.stringify(user));

  if (token) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: 'PUT',
        headers: getHeaders(token),
        body: JSON.stringify({ data: { two_factor_enabled: enable } })
      });
    } catch (err) {
      console.warn('2FA update error:', err);
    }
  }

  return { success: true, enabled: enable };
}

/**
 * Automatically populates staff dashboard UI with authenticated staff profile
 */
async function populateStaffUI() {
  const user = getCurrentUser();
  if (!user) return null;

  const metadata = user.user_metadata || {};
  let fullName = metadata.full_name || 'Clinical Staff Member';
  let roleTitle = metadata.role_title || metadata.professional_role || 'Staff Medical Officer';
  let facility = metadata.facility || 'St. Jude Regional Blood Bank';

  // Check public.profiles if available
  const token = localStorage.getItem('lifeline_token');
  if (token && user.id) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=*`, {
        headers: getHeaders(token)
      });
      if (res.ok) {
        const rows = await res.json();
        if (rows && rows.length > 0) {
          if (rows[0].full_name) fullName = rows[0].full_name;
        }
      }
    } catch (e) {
      console.warn('Could not query staff profile:', e);
    }
  }

  // Populate user name and title in header
  document.querySelectorAll('.user-name').forEach(el => el.textContent = fullName);
  document.querySelectorAll('.user-type').forEach(el => el.textContent = roleTitle);

  // Populate hero section
  const heroFacility = document.querySelector('.hero .chips .pill:first-child');
  if (heroFacility) {
    heroFacility.textContent = `${facility} • Transfusion Medicine Ward`;
  }
  const heroLoggedText = document.querySelector('.hero p');
  if (heroLoggedText) {
    heroLoggedText.innerHTML = `Logged in as: <b>${fullName}</b> (${roleTitle}) • Shift: 08:00 – 16:00 (Room 3B)`;
  }

  return { fullName, roleTitle, facility };
}

/**
 * Universal Notification Bell initializer for Donor, Staff, and Admin pages.
 * Automatically activates on any page with .icon-btn.bell that doesn't already have #notifPanel or [data-feed].
 */
async function initUniversalNotifications() {
  const bellBtn = document.querySelector('.icon-btn.bell');
  if (!bellBtn) return;
  if (document.getElementById('notifPanel')) return;
  if (bellBtn.hasAttribute('data-feed')) return;

  // Inject styles once
  if (!document.getElementById('lifeline-notif-styles')) {
    const style = document.createElement('style');
    style.id = 'lifeline-notif-styles';
    style.textContent = `
      .notif-panel {
        position: absolute; top: calc(var(--topbar-h, 64px) - 4px); right: 60px;
        width: 380px; max-height: 480px; background: #fff; border-radius: 12px;
        box-shadow: 0 10px 25px rgba(0,0,0,0.15), 0 4px 6px rgba(0,0,0,0.05);
        border: 1px solid #EFE6E3; z-index: 250; overflow: hidden;
        animation: notifSlideIn 0.2s ease-out;
      }
      @keyframes notifSlideIn { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:translateY(0); } }
      .notif-header { display:flex; align-items:center; justify-content:space-between; padding:16px 20px 12px; border-bottom:1px solid #EFE6E3; }
      .notif-header h3 { font-family:'Montserrat',sans-serif; font-size:16px; font-weight:700; color:#1E1B19; margin:0; }
      .notif-clear { background:none; border:none; font-size:12px; font-weight:600; color:#B7131A; cursor:pointer; }
      .notif-clear:hover { text-decoration:underline; }
      .notif-list { max-height:400px; overflow-y:auto; padding:8px 0; }
      .notif-item { display:flex; align-items:flex-start; gap:12px; padding:14px 20px; border-bottom:1px solid rgba(239,230,227,0.5); position:relative; cursor:pointer; }
      .notif-item:last-child { border-bottom:none; }
      .notif-item:hover { background:#FBF2EE; }
      .notif-item.unread { background:rgba(183,19,26,0.03); }
      .notif-item.unread::before { content:''; position:absolute; left:8px; top:50%; transform:translateY(-50%); width:6px; height:6px; border-radius:50%; background:#B7131A; }
      .notif-icon { flex-shrink:0; width:36px; height:36px; display:flex; align-items:center; justify-content:center; border-radius:10px; }
      .notif-icon.green { background:#D1FAE5; color:#059669; }
      .notif-icon.red   { background:#FFDAD6; color:#B7131A; }
      .notif-icon.amber { background:#FEF3C7; color:#F59E0B; }
      .notif-icon.blue  { background:#DBEAFE; color:#2563EB; }
      .notif-body { flex:1; min-width:0; }
      .notif-title { font-size:13px; font-weight:600; color:#1E1B19; line-height:1.3; }
      .notif-desc { font-size:12px; color:#5B403D; line-height:1.4; margin-top:2px; }
      .notif-time { font-size:11px; color:#9CA3AF; margin-top:4px; font-weight:500; }
      @media (max-width:600px) { .notif-panel { right:8px; left:8px; width:auto; } }
    `;
    document.head.appendChild(style);
  }

  // Detect portal role from path
  const path = window.location.pathname.toLowerCase();
  const portal = path.includes('/admin/') ? 'admin' : path.includes('/staff/') ? 'staff' : 'donor';
  const readKey = `lifeline_${portal}_notif_read`;

  // Inject dropdown DOM
  const panel = document.createElement('div');
  panel.className = 'notif-panel';
  panel.id = 'notifPanel';
  panel.style.display = 'none';
  const headerTitle = portal === 'admin' ? 'Admin Notifications' : portal === 'staff' ? 'Staff Notifications' : 'Notifications';
  panel.innerHTML = `
    <div class="notif-header">
      <h3>${headerTitle}</h3>
      <button type="button" id="markAllRead" class="notif-clear">Mark all read</button>
    </div>
    <div class="notif-list" id="notifList"></div>
  `;
  bellBtn.insertAdjacentElement('afterend', panel);

  const bellDot = bellBtn.querySelector('.bell-dot');
  const notifList = panel.querySelector('#notifList');
  const markAllReadBtn = panel.querySelector('#markAllRead');

  bellBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.style.display = panel.style.display !== 'none' ? 'none' : 'block';
  });
  document.addEventListener('click', (e) => {
    if (!panel.contains(e.target) && !bellBtn.contains(e.target)) {
      panel.style.display = 'none';
    }
  });

  async function buildNotifications() {
    const items = [];
    if (portal === 'donor') {
      const profile = await getDonorProfile();
      if (profile) {
        if (profile.isEligibleToday) {
          items.push({ icon: 'check_circle', color: 'green', title: 'You are eligible to donate!', desc: 'Your 56-day recovery period is complete. You can schedule a donation.', time: 'Eligibility', href: '../submit-donation/index.html', unread: true });
        } else {
          items.push({ icon: 'schedule', color: 'blue', title: `${profile.daysRemaining} days until next eligible date`, desc: `Next donation window opens on ${profile.nextEligibleDate}.`, time: '56-Day Cycle', href: '../dashboard/index.html', unread: profile.daysRemaining <= 7 });
        }
        items.push({ icon: 'military_tech', color: 'amber', title: `Badge: ${profile.tier}`, desc: profile.tierSub, time: 'Milestone', href: '../profile/index.html', unread: false });
      }
      const drives = JSON.parse(localStorage.getItem('lifeline_drives') || '[]').filter(d => d.status === 'Published' || d.status === 'Ongoing');
      if (drives.length > 0) {
        items.push({ icon: 'event_available', color: 'red', title: `${drives.length} Active Donation Drive${drives.length > 1 ? 's' : ''}`, desc: `Latest: ${drives[0].title} at ${drives[0].venue || drives[0].facility}.`, time: 'Open for Application', href: '../donation-drives/index.html', unread: true });
      }
      items.push({ icon: 'favorite', color: 'green', title: 'Pre-donation reminder', desc: 'Drink extra water, eat iron-rich meals, and bring a valid photo ID.', time: 'Health Tip', unread: false });
    } else if (portal === 'staff') {
      const reviews = JSON.parse(localStorage.getItem('lifeline_staff_reviews') || '[]').filter(r => r.status && r.status.toLowerCase().includes('pending'));
      const apps = JSON.parse(localStorage.getItem('lifeline_drive_applications') || '[]').filter(a => a.status === 'Pending');
      items.push({ icon: 'pending_actions', color: 'amber', title: `${reviews.length} Pending Donor Review${reviews.length === 1 ? '' : 's'}`, desc: 'Donor intake submissions awaiting clinical screening and volume logging.', time: 'Review Queue', href: '../pending-reviews/index.html', unread: reviews.length > 0 });
      items.push({ icon: 'event_available', color: 'blue', title: `${apps.length} Pending Drive Application${apps.length === 1 ? '' : 's'}`, desc: 'Review and approve donor applications for published drives.', time: 'Donation Drives', href: '../donation-drives/index.html', unread: apps.length > 0 });
      items.push({ icon: 'warning', color: 'red', title: 'Critical Shortage: O- & Platelets', desc: 'O- Universal Donor and Platelet reserves require urgent replenishment.', time: 'Freezer Vault #4', href: '../dashboard/index.html', unread: true });
    } else {
      // Admin portal
      const drives = JSON.parse(localStorage.getItem('lifeline_drives') || '[]');
      const published = drives.filter(d => d.status === 'Published' || d.status === 'Ongoing').length;
      const apps = JSON.parse(localStorage.getItem('lifeline_drive_applications') || '[]').length;
      items.push({ icon: 'campaign', color: 'blue', title: `${published} Active Donation Drive${published === 1 ? '' : 's'} Network-Wide`, desc: `${apps} total donor applications tracked across regional drives.`, time: 'Network Drives', href: '../donation-drives/index.html', unread: true });
      items.push({ icon: 'local_hospital', color: 'amber', title: 'Partner Facility Compliance', desc: 'Monitor hospital & blood bank accreditation and cold-chain status.', time: 'Facilities', href: '../hospitals-blood-banks/index.html', unread: true });
      items.push({ icon: 'warning', color: 'red', title: 'Regional O- Reserve Alert', desc: 'O- supply below target threshold at regional trauma centers.', time: 'System Alert', href: '../dashboard/index.html', unread: false });
    }
    return items;
  }

  let cachedItems = [];
  async function render() {
    cachedItems = await buildNotifications();
    const readSet = JSON.parse(localStorage.getItem(readKey) || '[]');
    const unreadCount = cachedItems.filter((n, i) => n.unread && !readSet.includes(i)).length;
    if (bellDot) bellDot.style.display = unreadCount > 0 ? 'block' : 'none';

    notifList.innerHTML = cachedItems.map((n, i) => `
      <div class="notif-item ${n.unread && !readSet.includes(i) ? 'unread' : ''}" data-href="${n.href || ''}">
        <div class="notif-icon ${n.color}"><span class="material-symbols-outlined">${n.icon}</span></div>
        <div class="notif-body">
          <div class="notif-title">${n.title}</div>
          <div class="notif-desc">${n.desc}</div>
          <div class="notif-time">${n.time}</div>
        </div>
      </div>
    `).join('');

    notifList.querySelectorAll('.notif-item[data-href]').forEach(el => {
      const href = el.getAttribute('data-href');
      if (href) el.addEventListener('click', () => { window.location.href = href; });
    });
  }

  markAllReadBtn.addEventListener('click', () => {
    localStorage.setItem(readKey, JSON.stringify(cachedItems.map((_, i) => i)));
    render();
  });

  await render();
}

document.addEventListener('DOMContentLoaded', () => {
  initUniversalNotifications();
});

// -------------------------------------------------------------
// Admin Portal Functions (Drives, Staff Approvals, Activity Feed)
// -------------------------------------------------------------

/**
 * Fetch all donation drives from Supabase
 */
async function getDonationDrives() {
  const token = localStorage.getItem('lifeline_token');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/donation_drives?select=*&order=drive_date.asc`, {
    headers: getHeaders(token)
  });
  if (!res.ok) throw new Error(`Could not load donation drives (${res.status}): ${await res.text()}`);

  const drives = await res.json();
  if (!Array.isArray(drives)) throw new TypeError('Expected donation drives to be an array.');
  return drives;
}

/**
 * Insert a new donation drive into Supabase
 */
async function createDonationDrive(drive) {
  const token = localStorage.getItem('lifeline_token');
  if (!token) return { error: { message: 'Not authenticated' } };

  const payload = {
    title: drive.title,
    host_name: drive.host_name,
    drive_date: drive.drive_date,
    operating_hours: drive.operating_hours || '08:00 AM – 04:00 PM',
    location: drive.location,
    venue_details: drive.venue_details || '',
    target_units: Number(drive.target_units) || 100,
    registered_donors: 0,
    assigned_fleet: drive.assigned_fleet || 'Mobile Team Alpha',
    status: drive.status || 'Scheduled'
  };
  if (drive.hospital_id) payload.hospital_id = drive.hospital_id;

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/donation_drives`, {
      method: 'POST',
      headers: Object.assign({}, getHeaders(token), { 'Prefer': 'return=representation' }),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return { error: { message: data.message || JSON.stringify(data) } };
    return { data: Array.isArray(data) ? data[0] : data, error: null };
  } catch (err) {
    return { error: err };
  }
}

/**
 * Delete a donation drive by ID
 */
async function deleteDonationDrive(driveId) {
  const token = localStorage.getItem('lifeline_token');
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/donation_drives?id=eq.${driveId}`, {
      method: 'DELETE',
      headers: getHeaders(token)
    });
    return { success: res.ok };
  } catch (err) {
    return { success: false, error: err };
  }
}

/**
 * Fetch all staff accounts for Admin approval queue
 */
async function getStaffApprovals() {
  const token = localStorage.getItem('lifeline_token');
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?role=eq.staff&select=*&order=created_at.desc`, {
      headers: getHeaders(token)
    });
    if (!res.ok) throw new Error(await res.text());
    return await res.json();
  } catch (err) {
    console.error('Error fetching staff approvals:', err);
    return [];
  }
}

/**
 * Approve, Flag, or Reject a staff account and assign an approval code
 */
async function updateStaffApproval(staffId, approvalStatus, staffCode = null) {
  const token = localStorage.getItem('lifeline_token');
  if (!token) return { error: { message: 'Not authenticated' } };

  const payload = { status: approvalStatus, approval_status: approvalStatus };
  if (staffCode) payload.staff_code = staffCode;

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${staffId}`, {
      method: 'PATCH',
      headers: Object.assign({}, getHeaders(token), { 'Prefer': 'return=representation' }),
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return { error: { message: data.message || JSON.stringify(data) } };
    return { data: Array.isArray(data) ? data[0] : data, error: null };
  } catch (err) {
    return { error: err };
  }
}

/**
 * Build live Admin Recent Activities Feed + Dashboard Overview Data
 */
async function getAdminDashboardOverview() {
  const token = localStorage.getItem('lifeline_token');
  const headers = getHeaders(token);

  const [drivesRes, profilesRes, recordsRes, hospitalsRes] = await Promise.all([
    fetch(`${SUPABASE_URL}/rest/v1/donation_drives?select=*&order=created_at.desc&limit=10`, { headers }),
    fetch(`${SUPABASE_URL}/rest/v1/profiles?select=*&order=created_at.desc&limit=10`, { headers }),
    fetch(`${SUPABASE_URL}/rest/v1/donation_records?select=*&order=created_at.desc&limit=10`, { headers }),
    fetch(`${SUPABASE_URL}/rest/v1/hospitals?select=*&order=created_at.desc&limit=10`, { headers })
  ]);

  const drives = drivesRes.ok ? await drivesRes.json() : [];
  const profiles = profilesRes.ok ? await profilesRes.json() : [];
  const records = recordsRes.ok ? await recordsRes.json() : [];
  const hospitals = hospitalsRes.ok ? await hospitalsRes.json() : [];

  const activities = [];

  records.forEach(r => {
    const shortId = r.id ? String(r.id).slice(0, 8) : 'Submission';
    activities.push({
      icon: 'bloodtype',
      title: `Donation Record #${shortId} (${r.blood_type || 'Blood'})`,
      detail: `Preferred Date: ${r.preferred_date || 'N/A'} • Status: ${r.status || 'pending'}`,
      badge: r.status || 'pending',
      created_at: r.created_at
    });
  });

  profiles.forEach(p => {
    const isStaff = p.role === 'staff';
    activities.push({
      icon: isStaff ? 'medical_services' : 'person_add',
      title: `${isStaff ? 'Staff' : 'Donor'} Registered: ${p.full_name || 'New User'}`,
      detail: isStaff
        ? `${p.professional_role || 'Clinical Staff'} • Status: ${p.status || p.approval_status || 'Pending'}`
        : `Blood Group: ${p.blood_group || 'Unset'} • ${p.address || 'Registered Account'}`,
      badge: isStaff ? (p.status || p.approval_status || 'Pending') : 'Donor',
      created_at: p.created_at
    });
  });

  drives.forEach(d => {
    activities.push({
      icon: 'event_available',
      title: `Blood Drive Scheduled: ${d.title}`,
      detail: `${d.location || 'TBD'} • Target: ${d.target_units || 100} units`,
      badge: d.status || 'Scheduled',
      created_at: d.created_at
    });
  });

  activities.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

  return {
    drives,
    profiles,
    records,
    hospitals,
    activities: activities.slice(0, 12)
  };
}