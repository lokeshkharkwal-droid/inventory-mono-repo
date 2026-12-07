/**
 * Fetch the current business's locale (time zone + date/time format) from
 * kalnostics-new's `GET /tenant/locale`. Identity (and the tenant's configured
 * Localization settings set in Site Admin) is owned by kalnostics-new, so this
 * hits `VITE_KALNOSTICS_API_BASE` directly with the stored Bearer token — the
 * same pattern as `login` / `uploadAttachment` in `./http`.
 *
 * The result feeds the `src/lib/datetime` display-config singleton (via
 * `TenantConfigProvider`) so every `format*` helper renders UTC timestamps in the
 * business's configured time zone instead of UTC / the browser's zone.
 */
import axios from 'axios';
import { getAuthToken } from '@/lib/http';

const KALNOSTICS_BASE: string = import.meta.env.VITE_KALNOSTICS_API_BASE || '';

/** Response of kalnostics-new `GET /tenant/locale`. */
export interface TenantLocale {
  businessName: string;
  businessAddress?: string;
  timezone: string;
  currency: string;
  dateFormat: string;
  timeFormat: string;
  language: string;
}

interface MetaEnvelope<T> {
  success: boolean;
  data: T;
}

function unwrap<T>(body: unknown): T {
  if (
    typeof body === 'object' &&
    body !== null &&
    'success' in body &&
    'data' in body
  ) {
    return (body as MetaEnvelope<T>).data;
  }
  return body as T;
}

/** Fetch the caller tenant's configured locale for display-time conversion. */
export async function fetchTenantLocale(): Promise<TenantLocale> {
  const token = getAuthToken();
  const res = await axios.get(`${KALNOSTICS_BASE}/tenant/locale`, {
    headers: { Authorization: `Bearer ${token ?? ''}` },
  });
  return unwrap<TenantLocale>(res.data);
}
