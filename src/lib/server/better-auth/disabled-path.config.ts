/**
 * Better Auth routes closed over HTTP. Account changes go through remote functions, which ask
 * for the password first; leaving these open would let any signed-in browser skip that check.
 * Server-side `auth.api.*` calls are not affected.
 *
 * Paths are matched exactly, so every route is listed by name. Only sign-out, get-session,
 * `/ok` and `/error` stay open.
 */
export const AUTH_DISABLED_PATHS = [
  // Sign-in: the login page signs in through the `signIn` remote function, whose limiter
  // (`#server/rate-limit.ts`) is stricter than Better Auth's. Open, these would skip it.
  '/sign-in/email',
  '/sign-in/username',

  // Account and session changes: done through remote functions after a password check.
  '/is-username-available',
  '/update-user',
  '/change-email',
  '/change-password',
  '/set-password',
  '/delete-user',
  '/delete-user/callback',
  '/verify-password',
  '/list-sessions',
  '/revoke-session',
  '/revoke-sessions',
  '/revoke-other-sessions',
  '/update-session',

  // Admin plugin. The admin account has the `admin` role, so these would let a signed-in browser
  // set the password, change the email or create users with no password check. The admin
  // account is created with `auth.api.createUser` from a server-side script instead.
  '/admin/list-users',
  '/admin/get-user',
  '/admin/create-user',
  '/admin/update-user',
  '/admin/set-role',
  '/admin/set-user-password',
  '/admin/ban-user',
  '/admin/unban-user',
  '/admin/remove-user',
  '/admin/impersonate-user',
  '/admin/stop-impersonating',
  '/admin/list-user-sessions',
  '/admin/revoke-user-session',
  '/admin/revoke-user-sessions',
  '/admin/has-permission',

  // Unused: no social login, no email server, no OAuth tokens.
  '/sign-up/email',
  '/link-social',
  '/unlink-account',
  '/list-accounts',
  '/account-info',
  '/get-access-token',
  '/refresh-token',
  '/request-password-reset',
  '/reset-password',
  '/send-verification-email',
  '/verify-email'
] as const;
