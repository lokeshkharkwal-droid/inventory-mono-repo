/**
 * TenantConfigProvider — fetches the current business's locale (time zone, date
 * format, time format) once after login and feeds it to the app's date display
 * helpers (`src/lib/datetime`).
 *
 * It pushes the resolved values into the `datetime` module singleton so the many
 * plain `format*` helpers convert UTC timestamps against the business time zone
 * and render in its configured date/time pattern. Until the fetch resolves — or
 * if it fails — the platform defaults (`Asia/Kolkata` / `DD/MM/YYYY` / `12h`)
 * stay in effect, so nothing ever renders against an undefined zone.
 *
 * The configured time zone lives in kalnostics-new (Site Admin → business →
 * Localization), exposed via `GET /tenant/locale`. Mounted inside <AuthProvider>
 * (it reads `useAuth`) and under React Query.
 */
import { useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/app/providers/AuthProvider';
import { setDisplayConfig, DEFAULT_DISPLAY_CONFIG } from '@/lib/datetime';
import { fetchTenantLocale } from '@/lib/tenant-locale';

export function TenantConfigProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();

  const { data } = useQuery({
    queryKey: ['tenant-locale'],
    queryFn: fetchTenantLocale,
    enabled: isAuthenticated,
    staleTime: 10 * 60_000,
  });

  // Keep the datetime module singleton in sync with the resolved locale. Reset to
  // defaults on logout so a previous business's time zone never leaks into a new
  // session before its own locale loads.
  useEffect(() => {
    if (data) {
      setDisplayConfig({
        timeZone: data.timezone,
        dateFormat: data.dateFormat,
        timeFormat: data.timeFormat,
      });
    } else if (!isAuthenticated) {
      setDisplayConfig({ ...DEFAULT_DISPLAY_CONFIG });
    }
  }, [data, isAuthenticated]);

  return <>{children}</>;
}
