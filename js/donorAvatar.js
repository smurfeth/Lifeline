import { supabase } from './supabaseClient.js';
import { optimizeImage } from './imageOptimizer.js';

const avatarSelector = '[data-donor-avatar]';
const allowedAvatarDataUrl = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

export function applyDonorAvatar(avatarDataUrl) {
  const isValidAvatar = typeof avatarDataUrl === 'string' &&
    allowedAvatarDataUrl.test(avatarDataUrl);

  document.querySelectorAll(avatarSelector).forEach((image) => {
    if (isValidAvatar) {
      image.src = avatarDataUrl;
      image.classList.add('has-profile-photo');
    } else {
      image.src = image.dataset.fallbackSrc || image.src;
      image.classList.remove('has-profile-photo');
    }
  });
}

export function optimizeDonorAvatar(file) {
  return optimizeImage(file, 'profile photo');
}

document.addEventListener('DOMContentLoaded', async () => {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error('Unable to load donor profile photo:', error.message);
    return;
  }

  applyDonorAvatar(data.user?.user_metadata?.avatar_data_url);
});
