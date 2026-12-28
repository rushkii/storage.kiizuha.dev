import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { sequence } from '@sveltejs/kit/hooks';
import { building, dev } from '$app/env';
import { DATABASE_URL } from '$app/env/private';
import { auth } from '#lib/server/auth.ts';
import { assertDatabaseReady } from '#lib/server/db/check.ts';
import { touchSession } from '#lib/server/session-activity.ts';
import { svelteKitHandler } from 'better-auth/svelte-kit';

/**
 * Stops the bundled server from starting without a migrated database. `vite dev` runs the same
 * check from `vite.config.ts`, and a build has no database to check.
 */
export const init: ServerInit = async () => {
  if (building || dev) return;
  await assertDatabaseReady(DATABASE_URL);
};

const handleBetterAuth: Handle = async ({ event, resolve }) => {
  const session = await auth.api.getSession({ headers: event.request.headers });

  if (session) {
    event.locals.session = session.session;
    event.locals.user = session.user;
    await touchSession(session.session);
  }

  return svelteKitHandler({ event, resolve, auth, building });
};

/**
 * Headers for every response. The CSP only limits framing, `<base>` and plugins, so it never
 * blocks the app's own scripts; a route that sets its own CSP (the zip download) keeps it.
 * HSTS is not set: `.dev` is on the browsers' HSTS preload list, so HTTPS is already enforced.
 */
const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};
const BASE_CSP = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

const withSecurityHeaders = (response: Response) => {
  const apply = (target: Response) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (!target.headers.has(name)) target.headers.set(name, value);
    }
    if (!target.headers.has('Content-Security-Policy')) {
      target.headers.set('Content-Security-Policy', BASE_CSP);
    }
    return target;
  };
  try {
    return apply(response);
  } catch {
    // `Response.redirect()` and some fetch responses have immutable headers: copy, then set.
    return apply(new Response(response.body, response));
  }
};

const handleSecurityHeaders: Handle = async ({ event, resolve }) =>
  withSecurityHeaders(await resolve(event));

export const handle: Handle = sequence(handleSecurityHeaders, handleBetterAuth);

// App and framework errors are already safe to show. Unexpected ones get a short ID that
// the error page displays and the log line carries, so a report can be matched to its cause.
export const handleError: HandleServerError = ({ kind, error, event }) => {
  if (kind !== 'unknown') return error;

  const errorId = crypto.randomUUID().slice(0, 8);
  console.error(`[${errorId}] ${event.request.method} ${event.url.pathname}`, error);
  return { message: 'Internal Error', errorId };
};
