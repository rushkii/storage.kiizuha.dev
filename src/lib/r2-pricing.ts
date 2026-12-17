// Cloudflare R2 Standard storage pricing. Only storage above the free allowance is billed.

/** GB-month of storage R2 gives free each month. */
export const R2_FREE_GB_MONTH = 10;

/** Decimal gigabyte, matching `formatBytes`. Slightly over-estimates if R2 bills by GiB. */
const BYTES_PER_GB = 1e9;

type R2Rate = {
  /** USD per GB-month above the free allowance. */
  usdPerGbMonth: number;
  /** First day the rate applies (UTC); `null` for the rate in effect before any listed change. */
  from: Date | null;
};

// Oldest first. The 2027 rate starts January 1, 2027 for new subscriptions; this account is an
// existing subscription, so it moves on March 15, 2027.
const R2_RATES: R2Rate[] = [
  { usdPerGbMonth: 0.015, from: null },
  { usdPerGbMonth: 0.0185, from: new Date('2027-03-15T00:00:00Z') }
];

/** The rate in effect at `now`. */
export const currentR2Rate = (now = new Date()): R2Rate =>
  R2_RATES.findLast((rate) => !rate.from || rate.from <= now) ?? R2_RATES[0];

/** The next scheduled rate change after `now`, or `null` when none is announced. */
export const upcomingR2Rate = (now = new Date()): R2Rate | null =>
  R2_RATES.find((rate) => rate.from && rate.from > now) ?? null;

/** Gigabytes above the free allowance, if `bytes` stayed stored for the whole month. */
export const billableGb = (bytes: number) => Math.max(0, bytes / BYTES_PER_GB - R2_FREE_GB_MONTH);

/** Estimated monthly storage cost in USD for keeping `bytes` stored all month at `rate`. */
export const estimateMonthlyCost = (bytes: number, rate: R2Rate) =>
  billableGb(bytes) * rate.usdPerGbMonth;

/** Share of the free allowance used, 0–100. */
export const freeAllowancePercent = (bytes: number) =>
  Math.min(100, (bytes / (R2_FREE_GB_MONTH * BYTES_PER_GB)) * 100);

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usdRate = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 4
});

/** "$0.00", "< $0.01", "$1.23". */
export const formatUsd = (amount: number) =>
  amount > 0 && amount < 0.01 ? '< $0.01' : usd.format(amount);

/** A per-GB rate with its full precision, "$0.0185". */
export const formatUsdRate = (amount: number) => usdRate.format(amount);
