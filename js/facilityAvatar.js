import { supabase } from './supabaseClient.js';
import { optimizeImage } from './imageOptimizer.js';
import { showToast } from './toast.js';

const facilityLogoSelector = '[data-facility-logo]';
const facilityLogoPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function applyFacilityLogo(logoDataUrl) {
  const hasLogo = typeof logoDataUrl === 'string' && facilityLogoPattern.test(logoDataUrl);

  document.querySelectorAll(facilityLogoSelector).forEach((image) => {
    image.src = hasLogo ? logoDataUrl : image.dataset.fallbackSrc;
    image.classList.toggle('has-facility-logo', hasLogo);
  });

  const removeButton = document.getElementById('removeFacilityLogoBtn');
  if (removeButton) removeButton.hidden = !hasLogo;
}

async function getFacilityId(user) {
  const metadata = user.user_metadata || {};
  const metadataFacilityId = metadata.hospital_id || metadata.facility_id;
  if (metadataFacilityId) return metadataFacilityId;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('hospital_id')
    .eq('id', user.id)
    .maybeSingle();

  if (error) throw new Error(`Could not verify the staff facility: ${error.message}`);
  if (!profile?.hospital_id) throw new Error('This staff account is not linked to a facility.');
  return profile.hospital_id;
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
      if (hospital?.name) facilityName.textContent = hospital.name;
    } catch (facilityError) {
      console.error('Assigned facility lookup failed:', facilityError);
      showToast(facilityError.message || 'Could not load the assigned facility.', 'error');
    }
  }

  const fileInput = document.getElementById('facilityLogoInput');
  const editButton = document.getElementById('editFacilityLogoBtn');
  const removeButton = document.getElementById('removeFacilityLogoBtn');
  if (!fileInput || !editButton) return;

  editButton.addEventListener('click', () => fileInput.click());

  const setBusy = (busy) => {
    editButton.disabled = busy;
    if (removeButton) removeButton.disabled = busy;
  };

  const saveLogo = async (logoDataUrl) => {
    await getFacilityId(user);
    const { data: updated, error: updateError } = await supabase.auth.updateUser({
      data: {
        facility_logo_data_url: logoDataUrl
      }
    });

    if (updateError) throw new Error(`Could not save facility logo: ${updateError.message}`);
    applyFacilityLogo(updated.user?.user_metadata?.facility_logo_data_url || logoDataUrl);
    showToast('Facility logo saved across the staff portal.', 'success');
  };

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    setBusy(true);
    try {
      await saveLogo(await optimizeImage(file, 'facility logo'));
    } catch (saveError) {
      console.error('Facility logo update failed:', saveError);
      showToast(saveError.message || 'Could not save the facility logo.', 'error');
    } finally {
      fileInput.value = '';
      setBusy(false);
    }
  });

  if (removeButton) {
    removeButton.addEventListener('click', async () => {
      setBusy(true);
      try {
        await getFacilityId(user);
        const { error: updateError } = await supabase.auth.updateUser({
          data: {
            facility_logo_data_url: null
          }
        });

        if (updateError) throw new Error(`Could not remove facility logo: ${updateError.message}`);
        applyFacilityLogo(null);
        showToast('Facility logo removed.', 'success');
      } catch (removeError) {
        console.error('Facility logo removal failed:', removeError);
        showToast(removeError.message || 'Could not remove the facility logo.', 'error');
      } finally {
        setBusy(false);
      }
    });
  }
});
