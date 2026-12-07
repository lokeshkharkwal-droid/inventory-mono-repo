/**
 * Central date/time display helpers for the inventory frontend.
 *
 * The database stores every timestamp in **UTC**. These helpers convert a UTC
 * instant to the **configured business time zone** at display time only — never
 * on the way into the DB. This is the single place the whole app formats dates,
 * so a business's time zone / date & time format is applied consistently instead
 * of leaking the raw UTC value (or the operator's browser time zone) onto a page.
 *
 * Because most call sites are plain helper functions (not React components), the
 * active time zone / date & time format lives in a module-level singleton that
 * {@link TenantConfigProvider} updates after it fetches `GET /tenant/locale` from
 * kalnostics-new (the Site Admin → Localization settings). Until then, the
 * platform defaults are used as a safe fallback. The value only changes on login
 * / business switch (a reload), so a mutable singleton is sufficient — components
 * don't need to re-render mid-session.
 *
 * `dateFormat`/`timeFormat` are Site-Admin-configured (`dateFormat` is free text
 * with YYYY/YY/MM/DD tokens, `timeFormat` is `'12h'`/`'24h'`), so dates render
 * via a manual token replace here — the same technique kaltros-fe + the backend's
 * `formatTenantDate` use — rather than `Intl.DateTimeFormat`'s structured
 * options, which can't express an arbitrary `"DD/MM/YYYY"`-style pattern. Kept in
 * lockstep with kaltros-fe's `src/utils/datetime.ts` so a date reads identically
 * across both frontends.
 */

export interface DisplayConfig {
  /** IANA time zone, e.g. "Asia/Kolkata". */
  timeZone: string;
  /** Free-text date pattern (tokens: YYYY/YY/MM/DD), e.g. "DD/MM/YYYY". */
  dateFormat: string;
  /** Clock style: "12h" or "24h". */
  timeFormat: string;
}

/** Platform fallback used before the tenant locale loads (and on error). Mirrors kalnostics-new's `DEFAULT_SETTINGS`. */
export const DEFAULT_DISPLAY_CONFIG: DisplayConfig = {
  timeZone: 'Asia/Kolkata',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
};

let displayConfig: DisplayConfig = { ...DEFAULT_DISPLAY_CONFIG };

/** Set the active business time zone / date & time format (called by TenantConfigProvider). */
export function setDisplayConfig(cfg: Partial<DisplayConfig>): void {
  displayConfig = { ...displayConfig, ...cfg };
}

/** Current display config (time zone + date/time format). */
export function getDisplayConfig(): DisplayConfig {
  return displayConfig;
}

/** The active business IANA time zone. */
export function getBusinessTimeZone(): string {
  return displayConfig.timeZone;
}

export type DateInput = string | number | Date | null | undefined;

export interface DateFormatOptions {
  /** Returned for null / empty / invalid input (default "—"). */
  placeholder?: string;
  /** Override the tenant's configured date pattern (tokens: YYYY/YY/MM/DD) for this call only. */
  dateFormat?: string;
  /** Override the tenant's configured time format ("12h"/"24h") for this call only. */
  timeFormat?: string;
  /** Include seconds, e.g. a live clock — "15:30:07" / "03:30:07 pm". */
  second?: '2-digit';
}

const PLACEHOLDER = '—';

/** Parse any accepted input into a valid Date, or null. */
function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

const DATE_TOKEN_PATTERN = /YYYY|YY|MM|DD/g;

/** Render year/month/day fields (already resolved to the target zone/UTC) per `dateFormat`. */
function renderDateFields(
  year: number,
  month: number,
  day: number,
  dateFormat: string,
): string {
  const pattern = DATE_TOKEN_PATTERN.test(dateFormat)
    ? dateFormat
    : DEFAULT_DISPLAY_CONFIG.dateFormat;
  DATE_TOKEN_PATTERN.lastIndex = 0;
  return pattern.replace(DATE_TOKEN_PATTERN, (token) => {
    switch (token) {
      case 'YYYY':
        return String(year);
      case 'YY':
        return String(year).slice(-2);
      case 'MM':
        return pad2(month);
      case 'DD':
        return pad2(day);
      default:
        return token;
    }
  });
}

/** Render hour/minute[/second] per `timeFormat` ("12h" -> "03:30[:07] pm", "24h" -> "15:30[:07]"). */
function renderTimeFields(
  hours24: number,
  minutes: number,
  timeFormat: string,
  seconds?: number,
): string {
  const mm = pad2(minutes);
  const ss = seconds !== undefined ? `:${pad2(seconds)}` : '';
  if (timeFormat === '24h') return `${pad2(hours24)}:${mm}${ss}`;
  const period = hours24 >= 12 ? 'pm' : 'am';
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${mm}${ss} ${period}`;
}

/** Resolve a UTC instant's calendar/time fields in `timeZone` via `Intl.DateTimeFormat.formatToParts`. */
function partsInZone(d: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const val = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    year: val('year'),
    month: val('month'),
    day: val('day'),
    hour: val('hour') % 24,
    minute: val('minute'),
    second: val('second'),
  };
}

/** Date only, e.g. "02/09/2024" — in the business time zone and configured date format. */
export function formatDate(value: DateInput, opts?: DateFormatOptions): string {
  const { placeholder = PLACEHOLDER, dateFormat = displayConfig.dateFormat } = opts ?? {};
  const d = toDate(value);
  if (!d) return placeholder;
  const { year, month, day } = partsInZone(d, displayConfig.timeZone);
  return renderDateFields(year, month, day, dateFormat);
}

/** Date + time, e.g. "02/09/2024, 03:30 pm" — in the business time zone and configured date/time format. */
export function formatDateTime(value: DateInput, opts?: DateFormatOptions): string {
  const {
    placeholder = PLACEHOLDER,
    dateFormat = displayConfig.dateFormat,
    timeFormat = displayConfig.timeFormat,
  } = opts ?? {};
  const d = toDate(value);
  if (!d) return placeholder;
  const { year, month, day, hour, minute } = partsInZone(d, displayConfig.timeZone);
  const datePart = renderDateFields(year, month, day, dateFormat);
  return `${datePart}, ${renderTimeFields(hour, minute, timeFormat)}`;
}

/** Time only, e.g. "03:30 pm" — in the business time zone and configured time format. Pass `second: "2-digit"` for a live-clock-style "03:30:07 pm". */
export function formatTime(value: DateInput, opts?: DateFormatOptions): string {
  const { placeholder = PLACEHOLDER, timeFormat = displayConfig.timeFormat, second } = opts ?? {};
  const d = toDate(value);
  if (!d) return placeholder;
  const { hour, minute, second: sec } = partsInZone(d, displayConfig.timeZone);
  return renderTimeFields(hour, minute, timeFormat, second === '2-digit' ? sec : undefined);
}

/** ISO-style date "2024-09-02" (business time zone) — for compact/sortable columns. Always this literal pattern, independent of the tenant's configured date format. */
export function formatIsoDate(value: DateInput, opts?: Pick<DateFormatOptions, 'placeholder'>): string {
  const { placeholder = PLACEHOLDER } = opts ?? {};
  const d = toDate(value);
  if (!d) return placeholder;
  const { year, month, day } = partsInZone(d, displayConfig.timeZone);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Format a **date-only / calendar** value (e.g. a batch expiry date, a due date,
 * a date of birth) WITHOUT time zone shifting. Date-only ISO strings
 * ("1990-05-01") parse as UTC midnight, so we read the UTC calendar fields to
 * preserve the stored calendar date — otherwise a west-of-UTC business would roll
 * it back a day. Use this for pure calendar dates, never for true instants
 * (createdAt, collectedAt, payment timestamps). Still follows the tenant's
 * configured date format — only the time-zone conversion is skipped.
 */
export function formatCalendarDate(value: DateInput, opts?: DateFormatOptions): string {
  const { placeholder = PLACEHOLDER, dateFormat = displayConfig.dateFormat } = opts ?? {};
  const d = toDate(value);
  if (!d) return placeholder;
  return renderDateFields(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), dateFormat);
}

/**
 * `YYYY-MM-DD` for "today" in the configured **business** time zone — the correct
 * default for a date input whose value is a business calendar date. Unlike reading
 * the browser's own clock, this is the business's current day, so an operator whose
 * machine sits in a different zone than the business still defaults to the business
 * day.
 * @param now the instant to read (defaults to the current time).
 */
export function businessToday(now: Date = new Date()): string {
  const { year, month, day } = partsInZone(now, displayConfig.timeZone);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}
