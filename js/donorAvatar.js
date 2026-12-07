import { supabase } from './supabaseClient.js';
import { optimizeImage } from './imageOptimizer.js';

const AVATAR_SELECTOR = '[data-donor-avatar]';
const ALLOWED_AVATAR_REGEX = /^(data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+|https?:\/\/\S+)$/i;

function isValidAvatarSrc(value) {
  return typeof value === 'string' && ALLOWED_AVATAR_REGEX.test(value.trim());
}

export function applyDonorAvatar(avatarSrc) {
  const valid = isValidAvatarSrc(avatarSrc) ? avatarSrc.trim() : null;

  document.querySelectorAll(AVATAR_SELECTOR).forEach((image) => {
    const fallbackSrc = image.dataset.fallbackSrc || image.getAttribute('src') || '../../assets/donor-avatar.svg';
    image.src = valid || fallbackSrc;
    image.classList.toggle('has-profile-photo', Boolean(valid));
  });
}

export function optimizeDonorAvatar(file) {
  return optimizeImage(file, 'profile photo');
}

async function resolveDonorAvatarSrc() {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    console.error('Unable to load donor profile photo:', error.message);
    return null;
  }

  const user = data?.user;
  const meta = user?.user_metadata || {};

  // 1. Check user_metadata first
  const metaCandidate =
    meta.avatar_data_url ||
    meta.avatar_url ||
    meta.photo_url ||
    meta.profile_photo;
  if (isValidAvatarSrc(metaCandidate)) return metaCandidate;

  // 2. Fallback to donor/profile table if present
  if (user?.id) {
    for (const table of ['donors', 'profiles']) {
      const { data: row } = await supabase
        .from(table)
        .select('avatar_data_url, avatar_url, photo_url')
        .eq('id', user.id)
        .maybeSingle();

      const rowCandidate = row?.avatar_data_url || row?.avatar_url || row?.photo_url;
      if (isValidAvatarSrc(rowCandidate)) return rowCandidate;
    }
  }

  return null;
}

async function syncAvatar() {
  const src = await resolveDonorAvatarSrc();
  applyDonorAvatar(src);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', syncAvatar);
} else {
  syncAvatar();
}

window.addEventListener('donor-avatar-updated', (e) => {
  if (e.detail?.avatarUrl) {
    applyDonorAvatar(e.detail.avatarUrl);
  } else {
    syncAvatar();
  }
});