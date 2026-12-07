// js/donorDrives.js — Live Donor Donation Drives & Slot Booking Redirect
import { supabase } from './supabaseClient.js';
import { showToast } from './toast.js';

function applyDonorAvatar(avatarUrl) {
  document.querySelectorAll('[data-donor-avatar]').forEach((img) => {
    const fallbackSrc = img.dataset.fallbackSrc || '../../assets/donor-avatar.svg';
    img.onerror = () => {
      img.onerror = null;
      img.src = fallbackSrc;
    };
    img.src = avatarUrl && String(avatarUrl).trim() ? String(avatarUrl).trim() : fallbackSrc;
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  // 1. Verify active donor session
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    window.location.href = '../../login/index.html';
    return;
  }

  // 2. Populate Topbar User Pill, Avatar & Hero Eligibility Status
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const fullName = profile?.full_name || user.user_metadata?.full_name || 'Verified Donor';
  const bloodType =
    profile?.blood_group ||
    profile?.blood_type ||
    user.user_metadata?.blood_group ||
    user.user_metadata?.blood_type ||
    '—';
  const avatarUrl = profile?.avatar_url || profile?.photo_url || user.user_metadata?.avatar_url || '';

  const userNameEl = document.querySelector('.user-pill .user-name');
  const userTypeEl = document.querySelector('.user-pill .user-type');
  if (userNameEl) userNameEl.textContent = fullName;
  if (userTypeEl) userTypeEl.textContent = bloodType !== '—' ? `Blood Type ${bloodType}` : 'Donor';
  applyDonorAvatar(avatarUrl);

  const heroBloodType = document.querySelector('.hero-text p .red');
  if (heroBloodType && bloodType !== '—') heroBloodType.textContent = bloodType;

  // 3. Locate the drives container in your HTML
  const drivesContainer =
    document.getElementById('drivesList') ||
    document.getElementById('drivesGrid') ||
    document.querySelector('.drives-grid, .drives-list, .drive-grid, .cards-grid, main .container > section:last-of-type');

  const searchInput =
    document.getElementById('filterDriveSearch') ||
    document.querySelector('.topbar input[type="search"], main input[type="search"]');
  let allDrives = [];

  // 4. Fetch live rows from public.donation_drives + host hospitals
  async function loadDonationDrives() {
    const [{ data: drives, error: drivesError }, { data: hospitals }] = await Promise.all([
      supabase
        .from('donation_drives')
        .select('*')
        .order('event_date', { ascending: true }),
      supabase.from('hospitals').select('id, name, location')
    ]);

    if (drivesError) {
      console.error('Failed to load donation drives:', drivesError);
      showToast('Could not load donation drives: ' + drivesError.message, 'error');
      const driveCount = document.getElementById('liveDrivesCount');
      if (driveCount) driveCount.textContent = '—';
      if (drivesContainer) {
        drivesContainer.innerHTML =
          '<p class="drive-state error" role="alert">Donation drives could not be loaded. Please try again later.</p>';
      }
      return;
    }

    const hospitalMap = {};
    (hospitals || []).forEach((h) => { hospitalMap[h.id] = h; });

    allDrives = (drives || [])
      .filter((d) => !d.status || ['published', 'ongoing', 'active'].includes(d.status.toLowerCase()))
      .map((d) => ({
        ...d,
        hospital_name: hospitalMap[d.hospital_id]?.name || d.hospital_name || 'Accredited Blood Bank',
        hospital_location: hospitalMap[d.hospital_id]?.location || d.location || 'Cebu City'
      }));

    const driveCount = document.getElementById('liveDrivesCount');
    if (driveCount) driveCount.textContent = String(allDrives.length);
    renderDrives();
  }

  // 5. Render live drives & wire "Book Slot" -> submit-donation/index.html?drive_id=...&hospital_id=...&date=...
  function renderDrives() {
    if (!drivesContainer) return;

    const query = (searchInput?.value || '').trim().toLowerCase();
    const filtered = allDrives.filter((d) => {
      if (!query) return true;
      return (
        (d.title || d.name || '').toLowerCase().includes(query) ||
        (d.hospital_name || '').toLowerCase().includes(query) ||
        (d.hospital_location || '').toLowerCase().includes(query)
      );
    });

    if (filtered.length === 0) {
      drivesContainer.innerHTML = `
        <article class="card pad" style="grid-column: 1 / -1; text-align: center; padding: 36px;">
          <h3>No Active Community Drives Found</h3>
          <p style="color: #64748B; margin: 8px 0 18px;">You can still book a direct donation appointment at any partner hospital.</p>
          <a class="btn btn-primary" href="../submit-donation/index.html">Book Direct Hospital Slot</a>
        </article>
      `;
      return;
    }

    drivesContainer.innerHTML = filtered
      .map((drive) => {
        const title = drive.title || drive.name || 'Community Blood Drive';
        const rawDate = drive.event_date || drive.drive_date || '';
        const formattedDate = rawDate
          ? new Date(rawDate.split('T')[0] + 'T00:00:00').toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            })
          : 'Open Schedule';
        const timeText = drive.time_window || '08:00 AM – 04:00 PM';
        const venue = drive.location || drive.hospital_location;
        const slots = drive.slots_available ?? drive.max_capacity ?? 50;

        const params = new URLSearchParams();
        params.set('drive_id', drive.id);
        if (drive.hospital_id) params.set('hospital_id', drive.hospital_id);
        if (rawDate) params.set('date', rawDate.split('T')[0]);

        const bookHref = `../submit-donation/index.html?${params.toString()}`;

        return `
          <article class="card drive-card">
            <div class="drive-top" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
              <span class="pill-mint"><span class="dot"></span> ${drive.status || 'Open'}</span>
              <span style="font-size:12px;font-weight:600;color:#059669;">${slots} slots left</span>
            </div>
            <h3 style="margin:0 0 6px;">${title}</h3>
            <p style="margin:0 0 12px;font-size:13px;color:#475569;">
              Hosted by <strong>${drive.hospital_name}</strong>
            </p>
            <div class="drive-meta" style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:#64748B;margin-bottom:16px;">
              <div><strong>Date:</strong> ${formattedDate} &bull; ${timeText}</div>
              <div><strong>Location:</strong> ${venue}</div>
            </div>
            <a class="btn btn-primary" href="${bookHref}" style="width:100%;justify-content:center;">
              Book Slot &rarr;
            </a>
          </article>
        `;
      })
      .join('');
  }

  searchInput?.addEventListener('input', renderDrives);

  // 6. Wire Sidebar Logout
  const logoutBtn = document.querySelector('.sidebar-bottom .logout, #logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      await supabase.auth.signOut();
      window.location.href = '../../login/index.html';
    });
  }

  await loadDonationDrives();
});