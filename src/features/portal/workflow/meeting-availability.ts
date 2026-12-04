/**
 * The single definition of "when can a discovery meeting start".
 *
 * The client books directly instead of waiting for the owner to publish candidate times,
 * so this file is the whole negotiation: a fixed weekday window in half-hour steps, an
 * open weekend, one week of horizon, and everything already taken removed. It is pure and
 * takes `now` as an argument, so the same rules answer identically in a Server Component,
 * in the Server Action that accepts the booking, and in a test.
 *
 * `book_discovery_meeting` re-checks every rule here in SQL. This module exists to show a
 * usable screen and to say why a time was refused in Hebrew — never as the authority.
 */

export const meetingTimeZone = "Asia/Jerusalem";

/** Every discovery meeting is the same length; the grid below depends on it. */
export const meetingDurationMinutes = 30;

/** Sunday–Thursday: 16:00 up to a last start that still ends by 22:00. */
export const weekdayWindowStartHour = 16;
export const weekdayWindowEndHour = 22;
export const weekdayStepMinutes = 30;

/** Friday and Saturday are open around the clock and take a free time, not a slot. */
const openWeekdays: ReadonlySet<number> = new Set([5, 6]);

/** How far ahead the calendar reaches, and how little notice a booking may give. */
export const bookingHorizonDays = 7;
export const minimumLeadMinutes = 120;

export interface BusyWindow {
  readonly startsAt: string;
  readonly endsAt: string;
}

export interface MeetingSlotOption {
  /** Authoritative UTC instant; this is what the form posts. */
  readonly startsAt: string;
  /** `16:30`, in Jerusalem time. */
  readonly label: string;
}

export interface BookingDayBase {
  /** `YYYY-MM-DD` in Jerusalem time — the calendar day, not a UTC date. */
  readonly date: string;
  /** 0 = Sunday. */
  readonly weekday: number;
  /** `יום שלישי` */
  readonly weekdayLabel: string;
  /** `4 באוגוסט` */
  readonly dateLabel: string;
}

export interface BookingSlotDay extends BookingDayBase {
  readonly kind: "slots";
  readonly slots: readonly MeetingSlotOption[];
}

export interface BookingOpenDay extends BookingDayBase {
  readonly kind: "open";
  /** Already-taken ranges, so a free time entry is not a guess. */
  readonly busy: readonly { readonly label: string }[];
  /** False once the day is entirely in the past relative to the lead time. */
  readonly bookable: boolean;
}

export type BookingDay = BookingSlotDay | BookingOpenDay;

export type BookingRejection =
  | "invalid_time"
  | "outside_window"
  | "not_aligned"
  | "too_soon"
  | "too_far"
  | "time_taken";

export type BookingResolution =
  | { readonly ok: true; readonly startsAt: string; readonly endsAt: string }
  | { readonly ok: false; readonly reason: BookingRejection };

/* ------------------------------------------------------------------ *
 * Jerusalem time, without a date library.
 *
 * Every conversion goes through `Intl` with an explicit IANA zone, so Israeli DST is
 * handled by the platform's tz database rather than by an offset we would have to
 * maintain. Friday is exactly the day Israel starts DST at 02:00, and Friday is an open
 * booking day, so the gap hour is a real input — `instantFromLocal` returns null for it
 * instead of silently sliding the meeting an hour.
 * ------------------------------------------------------------------ */

const localPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: meetingTimeZone,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const weekdayLabelFormatter = new Intl.DateTimeFormat("he-IL", {
  timeZone: meetingTimeZone,
  weekday: "long",
});

const dateLabelFormatter = new Intl.DateTimeFormat("he-IL", {
  timeZone: meetingTimeZone,
  day: "numeric",
  month: "long",
});

const timeLabelFormatter = new Intl.DateTimeFormat("he-IL", {
  timeZone: meetingTimeZone,
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
});

interface LocalParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

function localParts(instant: Date): LocalParts {
  const parts = localPartsFormatter.formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value ?? "0";
    return Number.parseInt(value, 10);
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

function offsetMinutes(instant: Date): number {
  const parts = localParts(instant);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  return (asUtc - instant.getTime()) / 60_000;
}

/**
 * A Jerusalem wall-clock time as a UTC instant, or null when that time does not exist.
 *
 * Two passes: the offset that applies at the naive instant, then the offset that applies
 * at the corrected instant. The round-trip check afterwards is what rejects the DST gap —
 * 02:30 on a spring-forward Friday converts to 03:30 local, which is not what was asked
 * for, and booking it would put the meeting at an hour nobody chose.
 */
export function instantFromLocal(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): Date | null {
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  let instant = new Date(naive - offsetMinutes(new Date(naive)) * 60_000);
  instant = new Date(naive - offsetMinutes(instant) * 60_000);

  const back = localParts(instant);
  const matches =
    back.year === year &&
    back.month === month &&
    back.day === day &&
    back.hour === hour &&
    back.minute === minute;
  return matches ? instant : null;
}

function isoDate(year: number, month: number, day: number): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Calendar-day arithmetic on the local date, immune to the 23- and 25-hour days. */
function addLocalDays(
  parts: LocalParts,
  days: number
): { year: number; month: number; day: number; weekday: number } {
  const shifted = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + days)
  );
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  };
}

export function isOpenDay(weekday: number): boolean {
  return openWeekdays.has(weekday);
}

export function formatMeetingTime(instant: Date): string {
  return timeLabelFormatter.format(instant);
}

/* ------------------------------------------------------------------ *
 * The rules themselves.
 * ------------------------------------------------------------------ */

function overlapsBusy(
  startsAt: Date,
  busy: readonly BusyWindow[]
): boolean {
  const start = startsAt.getTime();
  const end = start + meetingDurationMinutes * 60_000;
  return busy.some((window) => {
    const busyStart = new Date(window.startsAt).getTime();
    const busyEnd = new Date(window.endsAt).getTime();
    return Number.isFinite(busyStart) && Number.isFinite(busyEnd)
      ? start < busyEnd && end > busyStart
      : false;
  });
}

/**
 * Whether any start in `[from, to]` still leaves a free meeting-length window.
 *
 * Open days are not a list of candidate times, so "is anything left on Friday" cannot be
 * answered by filtering slots. Merging what is taken and looking for the first gap is the
 * same question asked directly, and it is what stops a fully booked Friday from being
 * offered as a day with free time on it.
 */
function hasFreeStart(
  from: number,
  to: number,
  busy: readonly BusyWindow[]
): boolean {
  const duration = meetingDurationMinutes * 60_000;
  const merged: { start: number; end: number }[] = [];
  for (const window of busy) {
    const start = new Date(window.startsAt).getTime();
    const end = new Date(window.endsAt).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= from) continue;
    if (start > to + duration) continue;
    merged.push({ start, end });
  }
  merged.sort((left, right) => left.start - right.start);

  let candidate = from;
  for (const window of merged) {
    if (candidate + duration <= window.start) return candidate <= to;
    candidate = Math.max(candidate, window.end);
    if (candidate > to) return false;
  }
  return candidate <= to;
}

function bookingBounds(now: Date): { earliest: number; latest: number } {
  return {
    earliest: now.getTime() + minimumLeadMinutes * 60_000,
    latest: now.getTime() + bookingHorizonDays * 24 * 60 * 60_000,
  };
}

/**
 * Whether a specific instant may be booked, and if not, why.
 *
 * Shared by the grid (which never offers a time this would refuse) and the Server Action
 * (which is handed a time the browser chose and has to answer for it).
 */
export function validateBookingRequest(
  startsAt: Date,
  now: Date,
  busy: readonly BusyWindow[] = []
): BookingResolution {
  const time = startsAt.getTime();
  if (!Number.isFinite(time) || time % 60_000 !== 0) {
    return { ok: false, reason: "invalid_time" };
  }

  const { earliest, latest } = bookingBounds(now);
  if (time < earliest) return { ok: false, reason: "too_soon" };
  if (time > latest) return { ok: false, reason: "too_far" };

  const parts = localParts(startsAt);
  const weekday = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day)
  ).getUTCDay();

  if (!isOpenDay(weekday)) {
    const minutesIntoDay = parts.hour * 60 + parts.minute;
    const windowStart = weekdayWindowStartHour * 60;
    const windowEnd = weekdayWindowEndHour * 60;
    if (
      minutesIntoDay < windowStart ||
      minutesIntoDay + meetingDurationMinutes > windowEnd
    ) {
      return { ok: false, reason: "outside_window" };
    }
    if ((minutesIntoDay - windowStart) % weekdayStepMinutes !== 0) {
      return { ok: false, reason: "not_aligned" };
    }
  }

  if (overlapsBusy(startsAt, busy)) {
    return { ok: false, reason: "time_taken" };
  }

  return {
    ok: true,
    startsAt: startsAt.toISOString(),
    endsAt: new Date(time + meetingDurationMinutes * 60_000).toISOString(),
  };
}

/** `2026-08-07` + `18:30` as typed on an open day, resolved against the same rules. */
export function resolveLocalBooking(
  localDate: string,
  localTime: string,
  now: Date,
  busy: readonly BusyWindow[] = []
): BookingResolution {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(localTime);
  if (!dateMatch || !timeMatch) {
    return { ok: false, reason: "invalid_time" };
  }
  const instant = instantFromLocal(
    Number(dateMatch[1]),
    Number(dateMatch[2]),
    Number(dateMatch[3]),
    Number(timeMatch[1]),
    Number(timeMatch[2])
  );
  if (!instant) {
    return { ok: false, reason: "invalid_time" };
  }
  return validateBookingRequest(instant, now, busy);
}

export interface BookingWeek {
  readonly days: readonly BookingDay[];
  /** True when nothing at all is bookable — the screen has to say something else. */
  readonly empty: boolean;
}

/**
 * The next `bookingHorizonDays` of Jerusalem calendar days, each already filtered.
 *
 * Days with nothing left to offer are dropped rather than rendered empty: a column of
 * disabled buttons reads as a broken screen, and the client's question is only ever
 * "when can I", never "when could I have".
 */
export function buildBookingWeek(
  now: Date,
  busy: readonly BusyWindow[] = []
): BookingWeek {
  const today = localParts(now);
  const { earliest, latest } = bookingBounds(now);
  const days: BookingDay[] = [];

  for (let offset = 0; offset <= bookingHorizonDays; offset += 1) {
    const day = addLocalDays(today, offset);
    const date = isoDate(day.year, day.month, day.day);
    const reference = instantFromLocal(day.year, day.month, day.day, 12, 0);
    if (!reference) continue;

    const base: BookingDayBase = {
      date,
      weekday: day.weekday,
      weekdayLabel: weekdayLabelFormatter.format(reference),
      dateLabel: dateLabelFormatter.format(reference),
    };

    if (isOpenDay(day.weekday)) {
      const dayStart = instantFromLocal(day.year, day.month, day.day, 0, 0);
      const dayEnd = instantFromLocal(day.year, day.month, day.day + 1, 0, 0);
      if (!dayStart || !dayEnd) continue;
      const windowStart = Math.max(dayStart.getTime(), earliest);
      const windowEnd = Math.min(dayEnd.getTime(), latest);
      if (windowEnd <= windowStart) continue;
      if (!hasFreeStart(windowStart, windowEnd, busy)) continue;

      days.push({
        ...base,
        kind: "open",
        bookable: true,
        busy: busy
          .filter((window) => {
            const start = new Date(window.startsAt).getTime();
            const end = new Date(window.endsAt).getTime();
            return start < dayEnd.getTime() && end > dayStart.getTime();
          })
          .sort(
            (left, right) =>
              new Date(left.startsAt).getTime() - new Date(right.startsAt).getTime()
          )
          .map((window) => ({
            label: `${formatMeetingTime(new Date(window.startsAt))}–${formatMeetingTime(
              new Date(window.endsAt)
            )}`,
          })),
      });
      continue;
    }

    const slots: MeetingSlotOption[] = [];
    const lastStart =
      weekdayWindowEndHour * 60 - meetingDurationMinutes;
    for (
      let minutes = weekdayWindowStartHour * 60;
      minutes <= lastStart;
      minutes += weekdayStepMinutes
    ) {
      const instant = instantFromLocal(
        day.year,
        day.month,
        day.day,
        Math.floor(minutes / 60),
        minutes % 60
      );
      if (!instant) continue;
      const time = instant.getTime();
      if (time < earliest || time > latest) continue;
      if (overlapsBusy(instant, busy)) continue;
      slots.push({
        startsAt: instant.toISOString(),
        label: formatMeetingTime(instant),
      });
    }

    if (slots.length > 0) {
      days.push({ ...base, kind: "slots", slots });
    }
  }

  return { days, empty: days.length === 0 };
}

/** Only the open days of the current week, for the free-time picker's date list. */
export function openDaysOf(week: BookingWeek): readonly BookingOpenDay[] {
  return week.days.filter((day): day is BookingOpenDay => day.kind === "open");
}

export const bookingRejectionMessages: Record<BookingRejection, string> = {
  invalid_time: "השעה שנבחרה אינה תקינה. אפשר לנסות שעה אחרת.",
  outside_window:
    "בימים ראשון עד חמישי אפשר לקבוע בין 16:00 ל-22:00. בשישי ובשבת אפשר בכל שעה.",
  not_aligned: "בימים ראשון עד חמישי הפגישות נפתחות בכל חצי שעה עגולה.",
  too_soon: "צריך לפחות שעתיים התראה. אפשר לבחור מועד מאוחר יותר.",
  too_far: "אפשר לקבוע עד שבוע קדימה בלבד.",
  time_taken: "המועד הזה נתפס בינתיים. אפשר לבחור מועד אחר.",
};
