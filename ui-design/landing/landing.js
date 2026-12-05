(function () {
  const phoneLink = document.getElementById('emergencyPhoneLink');
  if (phoneLink) {
    const phoneLabel = phoneLink.querySelector('[data-phone-label]');
    const phoneNumber = phoneLabel.textContent.trim();
    let feedbackTimer;

    function isPhoneDevice() {
      const userAgent = navigator.userAgent || '';
      return /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(userAgent)
        || Boolean(navigator.userAgentData && navigator.userAgentData.mobile);
    }

    async function copyPhoneNumber() {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(phoneNumber);
        return;
      }

      const fallbackInput = document.createElement('textarea');
      fallbackInput.value = phoneNumber;
      fallbackInput.setAttribute('readonly', '');
      fallbackInput.style.position = 'fixed';
      fallbackInput.style.left = '-9999px';
      document.body.appendChild(fallbackInput);
      fallbackInput.select();

      let copied;
      try {
        copied = document.execCommand('copy');
      } finally {
        fallbackInput.remove();
      }
      if (!copied) throw new Error('The browser did not allow copying to the clipboard.');
    }

    phoneLink.addEventListener('click', async event => {
      if (isPhoneDevice()) return;
      event.preventDefault();

      try {
        await copyPhoneNumber();
        phoneLabel.textContent = 'Copied to clipboard';
      } catch (error) {
        console.error('Unable to copy the hotline number:', error);
        phoneLabel.textContent = `Copy failed — ${phoneNumber}`;
      }

      window.clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(() => {
        phoneLabel.textContent = phoneNumber;
      }, 2500);
    });
  }

  const container = document.getElementById('landingDrives');
  const state = document.getElementById('landingDriveState');
  const toggle = document.getElementById('toggleLandingDrives');
  const toggleLabel = document.getElementById('landingDriveToggleLabel');
  const toggleIcon = document.getElementById('landingDriveToggleIcon');
  const driveCount = document.getElementById('landingDriveCount');
  if (!container || !state || !toggle || !toggleLabel || !toggleIcon || !driveCount) return;
  const featuredDriveCount = 3;
  let activeDrives = [];

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]);
  }

  function getDateValue(drive) {
    return drive.drive_date || drive.event_date || drive.date || '';
  }

  function getDateKey(value) {
    const match = String(value).match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : '';
  }

  function getTodayKey() {
    const today = new Date();
    return [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0')
    ].join('-');
  }

  function formatDate(value) {
    const dateKey = getDateKey(value);
    if (!dateKey) return 'Date to be announced';

    const parts = dateKey.split('-').map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2]);
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    });
  }

  function getDriveTime(drive) {
    if (drive.operating_hours) return drive.operating_hours;
    if (drive.start_time || drive.end_time) {
      return [drive.start_time, drive.end_time].filter(Boolean).join(' – ');
    }
    return '';
  }

  function firstValue(values) {
    return values.find(value => typeof value === 'string' && value.trim()) || '';
  }

  function getRemainingSlots(drive) {
    const target = Number(drive.target_units || drive.target_donors || drive.max_capacity);
    if (!Number.isFinite(target) || target <= 0) return 'Availability to be confirmed';

    const registered = Number(drive.registered_donors || 0);
    const remaining = Math.max(0, target - (Number.isFinite(registered) ? registered : 0));
    return `${remaining} Slots Left`;
  }

  function getRegistrationUrl(drive, title, host, location, dateValue, time) {
    const params = new URLSearchParams();
    if (drive.id !== null && drive.id !== undefined) params.set('drive', drive.id);
    const dateKey = getDateKey(dateValue);
    if (dateKey) params.set('date', dateKey);
    if (drive.hospital_id) params.set('facility', drive.hospital_id);
    if (drive.start_time || drive.startTime) params.set('start', drive.start_time || drive.startTime);
    if (drive.end_time || drive.endTime) params.set('end', drive.end_time || drive.endTime);
    if (title) params.set('name', title);
    if (location) params.set('venue', location);
    if (host) params.set('host', host);
    if (time) params.set('time', time);
    const availableTimeSlots = drive.time_slots || drive.timeSlots;
    if (Array.isArray(availableTimeSlots) && availableTimeSlots.length) {
      params.set('slots', availableTimeSlots.join(','));
    } else if (typeof availableTimeSlots === 'string' && availableTimeSlots.trim()) {
      params.set('slots', availableTimeSlots);
    }
    return `../donor/submit-donation/index.html?${params.toString()}`;
  }

  function renderDrive(drive) {
    const title = firstValue([drive.title]);
    const host = firstValue([drive.host_name, drive.facility_name, drive.facility, drive.partner_name]);
    const location = firstValue([drive.location, drive.venue, drive.venue_details, drive.address]);
    const description = firstValue([drive.description]);
    const dateValue = getDateValue(drive);
    const time = getDriveTime(drive);
    const status = String(drive.status || '').trim().toLowerCase();
    const statusLabel = status === 'ongoing' ? 'Ongoing' : 'Upcoming';
    const statusClass = status === 'ongoing' ? 'bg-red' : 'bg-slate';
    const meta = [];

    if (location) {
      meta.push(`<li><span class="material-symbols-outlined" aria-hidden="true">location_on</span>${escapeHtml(location)}</li>`);
    }
    if (host) {
      meta.push(`<li><span class="material-symbols-outlined" aria-hidden="true">apartment</span>Partner: ${escapeHtml(host)}</li>`);
    }

    const descriptionMarkup = description
      ? `<p class="drive-desc">${escapeHtml(description)}</p>`
      : '';

    return `
      <article class="drive-card">
        <div class="drive-img" aria-hidden="true">
          <span class="material-symbols-outlined drive-cover-icon">bloodtype</span>
          <span class="tag ${statusClass}">${statusLabel}</span>
          <span class="slots">${escapeHtml(getRemainingSlots(drive))}</span>
        </div>
        <div class="drive-body">
          <div class="drive-date">
            <span class="material-symbols-outlined" aria-hidden="true">calendar_today</span>
            ${escapeHtml(formatDate(dateValue))} • ${escapeHtml(time || 'Time to be announced')}
          </div>
          <h3>${escapeHtml(title)}</h3>
          ${descriptionMarkup}
          <ul class="drive-meta">${meta.join('')}</ul>
          <a href="${escapeHtml(getRegistrationUrl(drive, title, host, location, dateValue, time))}" class="btn btn-primary btn-block">
            Register to Donate <span class="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
          </a>
        </div>
      </article>`;
  }

  function renderDrives(showAll) {
    const drivesToShow = showAll ? activeDrives : activeDrives.slice(0, featuredDriveCount);
    container.innerHTML = drivesToShow.map(renderDrive).join('');
    toggle.setAttribute('aria-expanded', String(showAll));
    toggleLabel.textContent = showAll ? 'Show Featured Drives' : 'Explore All Drives';
    toggleIcon.textContent = showAll ? 'arrow_upward' : 'arrow_forward';
  }

  async function loadDrives() {
    try {
      const drives = await getDonationDrives();
      const today = getTodayKey();
      activeDrives = drives
        .filter(drive => {
          if (!drive || !firstValue([drive.title])) return false;
          const status = String(drive.status || '').trim().toLowerCase();
          const dateKey = getDateKey(getDateValue(drive));
          return (status === 'published' || status === 'ongoing')
            && (status === 'ongoing' || !dateKey || dateKey >= today);
        })
        .sort((a, b) => getDateKey(getDateValue(a)).localeCompare(getDateKey(getDateValue(b))));

      driveCount.textContent = String(activeDrives.length);
      toggle.hidden = activeDrives.length <= featuredDriveCount;
      state.classList.remove('error');

      if (activeDrives.length === 0) {
        state.textContent = 'There are no upcoming donation drives right now. Please check back soon.';
        return;
      }

      state.hidden = true;
      renderDrives(false);
      toggle.addEventListener('click', event => {
        event.preventDefault();
        renderDrives(toggle.getAttribute('aria-expanded') !== 'true');
      });
    } catch (error) {
      console.error('Unable to load donation drives:', error);
      state.classList.add('error');
      state.setAttribute('role', 'alert');
      state.textContent = 'Donation drives could not be loaded. Please try again later.';
    }
  }

  loadDrives();
})();
