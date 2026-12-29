import { isIPv6 } from 'node:net';
import { getRequestEvent } from '$app/server';

/**
 * In-memory fixed-window limiter for password checks. Better Auth rate-limits only requests that
 * reach it over HTTP; `auth.api.*` calls made from remote functions skip its limiter, so every
 * remote function that checks a password limits itself here. Fine for a single instance.
 */
const WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 5;
/**
 * Attempts per window from all clients together, for actions anyone can call without signing in.
 * Slows guessing spread over many networks. While it is used up, nobody can sign in; sessions
 * that already exist keep working.
 */
const MAX_TOTAL_ATTEMPTS: Record<string, number> = { 'sign-in': 100 };

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

const sweep = (now: number) => {
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
};

/**
 * The network an attempt is counted under: an IPv4 address as it is, an IPv6 address as its /64.
 * One IPv6 connection usually gets a whole /64, so counting single addresses would give an
 * attacker a fresh limit for each of them.
 */
export const networkOf = (ip: string) => {
  const address = ip.trim().split('%')[0];
  if (!isIPv6(address)) return address;

  // `URL` writes every spelling of an address the same way: lowercase, hex only, `::` for zeros.
  const [head, tail] = new URL(`http://[${address}]`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];

  // `::ffff:a.b.c.d` is an IPv4 client.
  if (groups.slice(0, 5).every((group) => group === '0') && groups[5] === 'ffff') {
    return groups
      .slice(6)
      .map((group) => parseInt(group, 16))
      .flatMap((value) => [value >> 8, value & 255])
      .join('.');
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
};

/** Client network from the IP Better Auth sees (`x-real-ip`, set by Caddy). Empty in local dev. */
const clientNetwork = () => networkOf(getRequestEvent().request.headers.get('x-real-ip') ?? '');

/** The bucket for `key`, started again once its window is over. */
const bucketOf = (key: string, now: number) => {
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    buckets.set(key, bucket);
  }
  return bucket;
};

/**
 * Counts one attempt for `action` from this client and returns `false` once the client, or all
 * clients together, are over the limit. Keyed by network and, when given, by user, so one
 * network cannot lock out other users.
 */
export const takeAttempt = (action: string, userId = '') => {
  const now = Date.now();
  if (buckets.size > 10_000) sweep(now);

  const maxTotal = MAX_TOTAL_ATTEMPTS[action];
  const total = maxTotal === undefined ? null : bucketOf(`${action}:total`, now);
  // Checked first, so a flood over the total limit adds no more buckets.
  if (total && total.count >= maxTotal) return false;

  const client = bucketOf(`${action}:${clientNetwork()}:${userId}`, now);
  if (client.count >= MAX_ATTEMPTS) return false;

  // Refused attempts are not added to the total, so one client uses up at most its own share.
  client.count += 1;
  if (total) total.count += 1;
  return true;
};
