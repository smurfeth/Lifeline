function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character]));
}

function formatCertificateDate(value) {
  if (!value) return 'Not recorded';
  const raw = String(value);
  const dateValue = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00` : raw;
  const date = new Date(dateValue);
  return Number.isNaN(date.getTime())
    ? raw
    : date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

function createCertificateDialog() {
  const style = document.createElement('style');
  style.id = 'donationCertificateStyles';
  style.textContent = `
    .donation-certificate-dialog {
      width: min(820px, calc(100vw - 32px));
      max-width: 820px;
      max-height: calc(100vh - 32px);
      margin: auto;
      overflow: auto;
      padding: 24px;
      border: 0;
      border-radius: 16px;
      background: #F8FAFC;
      box-shadow: 0 24px 60px rgba(15, 23, 42, .28);
    }
    .donation-certificate-dialog::backdrop { background: rgba(15, 23, 42, .62); }
    .certificate-toolbar, .certificate-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .certificate-toolbar { margin-bottom: 16px; color: #475569; font-size: 14px; font-weight: 700; }
    .certificate-actions { justify-content: flex-end; margin-top: 16px; }
    .certificate-button {
      min-height: 38px;
      padding: 8px 14px;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      background: #fff;
      color: #334155;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .certificate-button.primary { border-color: #B7131A; background: #B7131A; color: #fff; }
    .certificate-paper {
      position: relative;
      overflow: hidden;
      padding: 44px 48px;
      border: 8px double #B7131A;
      background: #fff;
      color: #1E293B;
      text-align: center;
    }
    .certificate-paper::before {
      content: "LIFELINE";
      position: absolute;
      top: 50%;
      left: 50%;
      color: rgba(183, 19, 26, .035);
      font: 800 78px/1 Montserrat, sans-serif;
      letter-spacing: 8px;
      transform: translate(-50%, -50%) rotate(-18deg);
      pointer-events: none;
    }
    .certificate-brand, .certificate-title, .certificate-recipient, .certificate-copy,
    .certificate-facts, .certificate-footer { position: relative; }
    .certificate-brand { color: #B7131A; font: 800 18px/1.3 Montserrat, sans-serif; letter-spacing: 2px; }
    .certificate-subtitle { margin-top: 3px; color: #64748B; font-size: 10px; letter-spacing: 1.5px; text-transform: uppercase; }
    .certificate-title { margin: 28px 0 8px; color: #1E293B; font: 700 30px/1.2 Montserrat, sans-serif; }
    .certificate-recipient { margin: 18px 0 6px; color: #B7131A; font: 700 28px/1.25 Montserrat, sans-serif; overflow-wrap: anywhere; }
    .certificate-copy { max-width: 560px; margin: 0 auto; color: #475569; font-size: 14px; line-height: 1.7; }
    .certificate-facts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin: 26px auto;
      text-align: left;
    }
    .certificate-fact { padding: 11px 14px; border-radius: 8px; background: #FFF8F5; }
    .certificate-fact span { display: block; color: #64748B; font-size: 10px; font-weight: 700; letter-spacing: .7px; text-transform: uppercase; }
    .certificate-fact b { display: block; margin-top: 3px; color: #1E293B; font-size: 14px; overflow-wrap: anywhere; }
    .certificate-footer {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 20px;
      padding-top: 16px;
      border-top: 1px solid #E2E8F0;
      text-align: left;
    }
    .certificate-footer p { color: #64748B; font-size: 10px; }
    .certificate-signature { color: #334155; font: 600 12px/1.5 Montserrat, sans-serif; text-align: right; }
    .certificate-signature span { display: block; color: #64748B; font: 400 10px/1.5 Inter, sans-serif; }
    @media (max-width: 560px) {
      .donation-certificate-dialog { padding: 14px; }
      .certificate-paper { padding: 30px 18px; border-width: 5px; }
      .certificate-title { font-size: 23px; }
      .certificate-recipient { font-size: 22px; }
      .certificate-facts { gap: 8px; }
      .certificate-fact { padding: 9px; }
      .certificate-footer { align-items: flex-start; flex-direction: column; }
      .certificate-signature { text-align: left; }
    }
    @media print {
      @page { size: A4 landscape; margin: 12mm; }
      body > *:not(#donationCertificateDialog) { display: none !important; }
      #donationCertificateDialog:not([open]) { display: none !important; }
      #donationCertificateDialog[open] {
        position: static;
        display: block;
        width: 100%;
        max-width: none;
        max-height: none;
        margin: 0;
        padding: 0;
        overflow: visible;
        border: 0;
        border-radius: 0;
        box-shadow: none;
      }
      #donationCertificateDialog::backdrop { display: none; }
      .certificate-toolbar, .certificate-actions { display: none !important; }
      .certificate-paper { min-height: 175mm; }
    }
  `;
  document.head.append(style);

  const dialog = document.createElement('dialog');
  dialog.id = 'donationCertificateDialog';
  dialog.className = 'donation-certificate-dialog';
  dialog.setAttribute('aria-labelledby', 'donationCertificateTitle');
  dialog.innerHTML = `
    <div class="certificate-toolbar">
      <span>Donation Certificate</span>
      <button class="certificate-button" type="button" data-certificate-close aria-label="Close certificate">Close</button>
    </div>
    <article class="certificate-paper" id="donationCertificatePaper"></article>
    <div class="certificate-actions">
      <button class="certificate-button" type="button" data-certificate-close>Close</button>
      <button class="certificate-button primary" type="button" data-certificate-print>Print / Save PDF</button>
    </div>
  `;
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-certificate-close]')) {
      dialog.close();
    }
    if (event.target.closest('[data-certificate-print]')) {
      window.print();
    }
  });
  document.body.append(dialog);
  return dialog;
}

export function openDonationCertificate(record, donor = {}, facilityName = '') {
  if (String(record?.status || '').trim().toLowerCase() !== 'completed') {
    throw new Error('Certificates are available only for completed donations.');
  }

  let dialog = document.getElementById('donationCertificateDialog');
  if (!dialog) dialog = createCertificateDialog();

  const recordId = String(record.id || '').slice(0, 8).toUpperCase();
  const donorName = donor.full_name || donor.name || 'Lifeline Donor';
  const bloodType = record.blood_type || donor.blood_type || donor.blood_group || 'Not recorded';
  const volume = Number(record.volume_ml);
  const volumeLabel = Number.isFinite(volume) && volume > 0 ? `${volume} mL` : 'Not recorded';
  const donationDate = formatCertificateDate(
    record.donation_date || record.preferred_date || record.created_at
  );
  const issuedDate = formatCertificateDate(new Date().toISOString());
  const paper = dialog.querySelector('#donationCertificatePaper');

  paper.innerHTML = `
    <div class="certificate-brand">LIFELINE</div>
    <p class="certificate-subtitle">Your Blood. Their Hope.</p>
    <h1 class="certificate-title" id="donationCertificateTitle">Certificate of Blood Donation</h1>
    <p class="certificate-copy">This certificate recognizes</p>
    <h2 class="certificate-recipient">${escapeHtml(donorName)}</h2>
    <p class="certificate-copy">
      for completing a voluntary blood donation. Your generosity helps strengthen the community
      blood supply and brings hope to patients in need.
    </p>
    <div class="certificate-facts">
      <div class="certificate-fact"><span>Donation date</span><b>${escapeHtml(donationDate)}</b></div>
      <div class="certificate-fact"><span>Facility</span><b>${escapeHtml(facilityName || 'Accredited Blood Bank')}</b></div>
      <div class="certificate-fact"><span>Blood type</span><b>${escapeHtml(bloodType)}</b></div>
      <div class="certificate-fact"><span>Collected volume</span><b>${escapeHtml(volumeLabel)}</b></div>
    </div>
    <footer class="certificate-footer">
      <div><p>Verified completed donation record</p><b>LL-${escapeHtml(recordId)}</b><p>Issued ${escapeHtml(issuedDate)}</p></div>
      <div class="certificate-signature">Lifeline<span>Donation Records</span></div>
    </footer>
  `;
  if (!dialog.open) dialog.showModal();
}