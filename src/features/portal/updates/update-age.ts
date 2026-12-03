import { formatLocale, timeZone } from "@/lib/i18n/locale";

const absolute = new Intl.DateTimeFormat(formatLocale, {
  timeZone,
  day: "numeric",
  month: "short",
});

const relative = new Intl.RelativeTimeFormat(formatLocale, { numeric: "auto" });

/**
 * How long ago the last update was published, in the client's words.
 *
 * Called from Server Components only: it reads the clock, so rendering it inside a client
 * component would make the first client render disagree with the server's.
 */
export function formatUpdateAge(
  publishedAt: string | null,
  now: Date = new Date()
): string {
  if (!publishedAt) return "טרם פורסם";

  const published = new Date(publishedAt);
  if (Number.isNaN(published.getTime())) return "טרם פורסם";

  const elapsedMs = now.getTime() - published.getTime();
  const days = Math.floor(elapsedMs / 86_400_000);

  if (elapsedMs < 0) return absolute.format(published);
  if (elapsedMs < 3_600_000) return "היום";
  if (days < 1) return "היום";
  if (days < 7) return relative.format(-days, "day");
  // Past a week "לפני 23 ימים" stops being easier to read than the date itself.
  return absolute.format(published);
}
