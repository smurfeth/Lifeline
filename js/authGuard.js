// js/authGuard.js — Role-Based Route Guards for Admin, Staff & Donor Portals
import { supabase } from './supabaseClient.js';

/**
 * Protects a page based on allowed roles.
 * @param {Array<string>} allowedRoles e.g., ['staff', 'admin']
 * @param {string} loginPath Relative path to login/index.html
 */
export async function requireAuth(allowedRoles = [], loginPath = '../../login/index.html') {
  // Prevent flash of protected UI before role check finishes
  document.documentElement.style.visibility = 'hidden';

  const { data: { user }, error } = await supabase.auth.getUser();

  // If no user is logged in, send them straight to login
  if (error || !user) {
    window.location.replace(loginPath);
    return null;
  }

  // Fetch the role and profile details from public.profiles
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, role, hospital_id')
    .eq('id', user.id)
    .single();

  const actualRole = (profile?.role || user.user_metadata?.role || '').toLowerCase();
  const normalizedAllowed = allowedRoles.map((r) => r.toLowerCase());

  // If role check is specified and user's role does not match, redirect to login
  if (normalizedAllowed.length > 0 && !normalizedAllowed.includes(actualRole)) {
    window.location.replace(loginPath);
    return null;
  }

  document.documentElement.style.visibility = 'visible';
  return { user, profile };
}

/**
 * Shortcut guard for every page in ui-design/admin/
 */
export async function requireAdmin(loginPath = '../../login/index.html') {
  return requireAuth(['admin'], loginPath);
}

/**
 * Shortcut guard for every page in ui-design/staff/
 */
export async function requireStaff(loginPath = '../../login/index.html') {
  return requireAuth(['staff'], loginPath);
}

/**
 * Shortcut guard for every page in ui-design/donor/
 */
export async function requireDonor(loginPath = '../../login/index.html') {
  return requireAuth(['donor'], loginPath);
}