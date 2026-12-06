import { supabase } from './supabaseClient.js';
import { optimizeImage } from './imageOptimizer.js';
import { showToast } from './toast.js';

const facilityLogoSelector = '[data-facility-logo]';
const facilityLogoPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const leadAdminPhotoPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function applyFacilityLogo(logoDataUrl) {
  const hasLogo = typeof logoDataUrl === 'string' && facilityLogoPattern.test(logoDataUrl);

  document.querySelectorAll(facilityLogoSelector).forEach((image) => {
    image.src = hasLogo ? logoDataUrl : image.dataset.fallbackSrc;
    image.classList.toggle('has-facility-logo', hasLogo);
  });

}

function getInitials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'LA';
}

function getCareerTitle(title) {
  const careerTitle = String(title || '')
    .replace(/\s*(?:[,&/-]\s*)?(?:registered\s+)?lead administrator\b/i, '')
    .replace(/^[\s,&/-]+|[\s,&/-]+$/g, '')
    .trim();
  return careerTitle || 'Chief Pathologist';
}

function applyLeadAdminPhoto(photoDataUrl, name) {
  const image = document.getElementById('leadAdminPhoto');
  const initials = document.getElementById('leadAdminInitials');
  if (!image || !initials) return;

  if (typeof photoDataUrl === 'string' && leadAdminPhotoPattern.test(photoDataUrl)) {
    image.src = photoDataUrl;
    image.alt = `${name} profile photo`;
    image.hidden = false;
    initials.hidden = true;
  } else {
    image.removeAttribute('src');
    image.hidden = true;
    initials.textContent = getInitials(name);
    initials.hidden = false;
  }
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
}

async function getFacilityId(user) {
  const metadata = user.user_metadata || {};
  const metadataFacilityId = metadata.hospital_id || metadata.facility_id;
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (error) throw new Error(`Could not verify the staff facility: ${error.message}`);

  const profileFacilityId = profile?.hospital_id || profile?.facility_id;
  if (isUuid(profileFacilityId)) return profileFacilityId;
  if (isUuid(metadataFacilityId)) return metadataFacilityId;

  const facilityCode = profile?.facility_code || metadata.facility_code || profileFacilityId || metadataFacilityId;
  if (facilityCode) {
    const { data: hospitals, error: hospitalsError } = await supabase
      .from('hospitals')
      .select('*');

    if (hospitalsError) throw new Error(`Could not look up the assigned facility: ${hospitalsError.message}`);

    const code = String(facilityCode).trim().toLowerCase();
    const hospital = (hospitals || []).find((item) =>
      ['facility_code', 'hospital_code', 'code', 'license', 'license_number']
        .some((key) => String(item[key] || '').trim().toLowerCase() === code)
    );
    if (isUuid(hospital?.id)) return hospital.id;

    throw new Error(`Assigned facility code "${facilityCode}" could not be matched to a hospital record.`);
  }

  throw new Error('This staff account is not linked to a facility.');
}

document.addEventListener('DOMContentLoaded', async () => {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error('Unable to load facility logo:', error.message);
    return;
  }

  const user = data.user;
  if (!user) return;

  applyFacilityLogo(user.user_metadata?.facility_logo_data_url);

  const { data: staffProfile, error: staffProfileError } = await supabase
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .maybeSingle();
  if (staffProfileError) {
    console.error('Unable to load lead administrator profile:', staffProfileError.message);
  }

  const metadata = user.user_metadata || {};
  let savedLeadAdminProfile = {
    name: metadata.lead_admin_name || staffProfile?.full_name || metadata.full_name || user.email?.split('@')[0] || 'Lead Administrator',
    title: getCareerTitle(metadata.lead_admin_title),
    photo: metadata.lead_admin_photo_data_url || ''
  };
  const leadAdminName = document.getElementById('leadAdminName');
  const leadAdminTitle = document.getElementById('leadAdminTitle');
  const navStaffName = document.getElementById('navStaffName');
  const navStaffTitle = document.getElementById('navStaffTitle');
  const nameInput = document.getElementById('leadAdminNameInput');
  const titleInput = document.getElementById('leadAdminTitleInput');
  const leadAdminCard = document.getElementById('leadAdminCard');
  const leadAdminDetails = document.getElementById('leadAdminDetails');
  const leadAdminFields = document.getElementById('leadAdminFields');
  const leadAdminBadge = document.getElementById('leadAdminBadge');
  const editLeadAdminButton = document.getElementById('editLeadAdminBtn');
  const cancelLeadAdminButton = document.getElementById('cancelLeadAdminBtn');
  const saveLeadAdminButton = document.getElementById('saveLeadAdminBtn');
  const editLeadAdminPhotoButton = document.getElementById('editLeadAdminPhotoBtn');
  const leadAdminPhotoInput = document.getElementById('leadAdminPhotoInput');

  function renderLeadAdminProfile(profile) {
    if (leadAdminName) leadAdminName.textContent = profile.name;
    if (leadAdminTitle) leadAdminTitle.textContent = profile.title;
    if (navStaffName) navStaffName.textContent = profile.name;
    if (navStaffTitle) navStaffTitle.textContent = profile.title;
    applyLeadAdminPhoto(profile.photo, profile.name);
  }

  renderLeadAdminProfile(savedLeadAdminProfile);

  if (
    leadAdminCard && leadAdminDetails && leadAdminFields && nameInput && titleInput &&
    editLeadAdminButton && cancelLeadAdminButton && saveLeadAdminButton &&
    editLeadAdminPhotoButton && leadAdminPhotoInput
  ) {
    let draftPhoto = savedLeadAdminProfile.photo;

    function setLeadAdminEditing(editing) {
      leadAdminCard.classList.toggle('editing', editing);
      leadAdminDetails.hidden = editing;
      leadAdminFields.hidden = !editing;
      if (leadAdminBadge) leadAdminBadge.hidden = editing;
      editLeadAdminButton.hidden = editing;
      cancelLeadAdminButton.hidden = !editing;
      saveLeadAdminButton.hidden = !editing;
      if (editing) {
        nameInput.value = savedLeadAdminProfile.name;
        titleInput.value = savedLeadAdminProfile.title;
        draftPhoto = savedLeadAdminProfile.photo;
      } else {
        renderLeadAdminProfile(savedLeadAdminProfile);
      }
    }

    editLeadAdminButton.addEventListener('click', () => setLeadAdminEditing(true));
    cancelLeadAdminButton.addEventListener('click', () => setLeadAdminEditing(false));
    nameInput.addEventListener('input', () => {
      applyLeadAdminPhoto(draftPhoto, nameInput.value.trim() || savedLeadAdminProfile.name);
    });
    editLeadAdminPhotoButton.addEventListener('click', () => {
      if (leadAdminCard.classList.contains('editing')) leadAdminPhotoInput.click();
    });

    leadAdminPhotoInput.addEventListener('change', async () => {
      const file = leadAdminPhotoInput.files?.[0];
      if (!file) return;

      try {
        draftPhoto = await optimizeImage(file, 'lead administrator photo');
        applyLeadAdminPhoto(draftPhoto, nameInput.value.trim() || savedLeadAdminProfile.name);
      } catch (photoError) {
        console.error('Lead administrator photo update failed:', photoError);
        showToast(photoError.message || 'Could not process the profile photo.', 'error');
      } finally {
        leadAdminPhotoInput.value = '';
      }
    });

    saveLeadAdminButton.addEventListener('click', async () => {
      const name = nameInput.value.trim();
      const enteredTitle = titleInput.value.trim();
      if (!name || !enteredTitle) {
        showToast('Enter both a name and a role or title.', 'error');
        return;
      }
      const title = getCareerTitle(enteredTitle);
      titleInput.value = title;

      editLeadAdminButton.disabled = true;
      cancelLeadAdminButton.disabled = true;
      saveLeadAdminButton.disabled = true;
      editLeadAdminPhotoButton.disabled = true;
      try {
        await getFacilityId(user);
        const { data: profileUpdate, error: profileError } = await supabase
          .from('profiles')
          .update({ full_name: name, role_title: title })
          .eq('id', user.id)
          .select('id')
          .maybeSingle();
        if (profileError) throw new Error(`Could not save the lead administrator name and occupation: ${profileError.message}`);
        if (!profileUpdate) throw new Error('The staff profile was not updated. Check that this account is linked to the facility.');

        const { data: updated, error: updateError } = await supabase.auth.updateUser({
          data: {
            lead_admin_name: name,
            lead_admin_title: title,
            role_title: title,
            lead_admin_photo_data_url: draftPhoto || null
          }
        });
        if (updateError) {
          throw new Error(`The name was saved, but the role and photo could not be saved: ${updateError.message}`);
        }

        user.user_metadata = updated.user?.user_metadata || user.user_metadata;
        savedLeadAdminProfile = {
          name: user.user_metadata?.lead_admin_name || name,
          title: user.user_metadata?.lead_admin_title || title,
          photo: user.user_metadata?.lead_admin_photo_data_url || draftPhoto
        };
        renderLeadAdminProfile(savedLeadAdminProfile);
        setLeadAdminEditing(false);
        showToast('Lead administrator profile updated.', 'success');
      } catch (saveError) {
        console.error('Lead administrator profile update failed:', saveError);
        showToast(saveError.message || 'Could not save the lead administrator profile.', 'error');
      } finally {
        editLeadAdminButton.disabled = false;
        cancelLeadAdminButton.disabled = false;
        saveLeadAdminButton.disabled = false;
        editLeadAdminPhotoButton.disabled = false;
      }
    });
  }

  const facilityName = document.getElementById('facilityName');
  if (facilityName) {
    try {
      const hospitalId = await getFacilityId(user);
      const { data: hospital, error: hospitalError } = await supabase
        .from('hospitals')
        .select('name')
        .eq('id', hospitalId)
        .maybeSingle();

      if (hospitalError) throw new Error(`Could not load assigned facility: ${hospitalError.message}`);
      if (hospital?.name && !localStorage.getItem('lifeline_facility_profile')) {
        facilityName.textContent = hospital.name;
      }
    } catch (facilityError) {
      console.error('Assigned facility lookup failed:', facilityError);
      showToast(facilityError.message || 'Could not load the assigned facility.', 'error');
    }
  }

});
