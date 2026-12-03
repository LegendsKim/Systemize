import { describe, expect, it } from "vitest";
import {
  buildBookingWeek,
  formatMeetingTime,
  instantFromLocal,
  isOpenDay,
  openDaysOf,
  resolveLocalBooking,
  validateBookingRequest,
  type BusyWindow,
} from "../meeting-availability";

/*
 * Every instant here is written in UTC and asserted through the Jerusalem formatter, so
 * the suite means the same thing on a CI runner in any zone. Israel is UTC+3 in August.
 */
const now = new Date("2026-08-03T06:00:00.000Z"); // Monday, 09:00 in Jerusalem.

function local(date: string, time: string): Date {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const instant = instantFromLocal(year, month, day, hour, minute);
  if (!instant) throw new Error(`no such local time: ${date} ${time}`);
  return instant;
}

function busyAt(date: string, time: string): BusyWindow {
  const startsAt = local(date, time);
  return {
    startsAt: startsAt.toISOString(),
    endsAt: new Date(startsAt.getTime() + 30 * 60_000).toISOString(),
  };
}

describe("Jerusalem conversion", () => {
  it("maps a wall-clock time to the instant that displays as that time", () => {
    expect(formatMeetingTime(local("2026-08-04", "18:30"))).toBe("18:30");
    expect(local("2026-08-04", "18:30").toISOString()).toBe(
      "2026-08-04T15:30:00.000Z"
    );
  });

  it("keeps working across the winter offset", () => {
    expect(formatMeetingTime(local("2026-12-15", "16:00"))).toBe("16:00");
    expect(local("2026-12-15", "16:00").toISOString()).toBe(
      "2026-12-15T14:00:00.000Z"
    );
  });

  it("refuses a wall-clock time that daylight saving skips", () => {
    // Israel starts DST at 02:00 on the Friday before the last Sunday of March.
    expect(instantFromLocal(2027, 3, 26, 2, 30)).toBeNull();
    expect(instantFromLocal(2027, 3, 26, 3, 30)).not.toBeNull();
  });
});

describe("validateBookingRequest", () => {
  it("accepts a half-hour start inside the weekday window", () => {
    const result = validateBookingRequest(local("2026-08-04", "16:30"), now);

    expect(result).toEqual({
      ok: true,
      startsAt: "2026-08-04T13:30:00.000Z",
      endsAt: "2026-08-04T14:00:00.000Z",
    });
  });

  it("rejects a weekday time before the window opens", () => {
    expect(validateBookingRequest(local("2026-08-04", "15:30"), now)).toEqual({
      ok: false,
      reason: "outside_window",
    });
  });

  it("rejects a weekday meeting that would run past 22:00", () => {
    expect(validateBookingRequest(local("2026-08-04", "21:30"), now).ok).toBe(
      true
    );
    expect(validateBookingRequest(local("2026-08-04", "22:00"), now)).toEqual({
      ok: false,
      reason: "outside_window",
    });
  });

  it("rejects a weekday time off the half-hour grid", () => {
    expect(validateBookingRequest(local("2026-08-04", "17:10"), now)).toEqual({
      ok: false,
      reason: "not_aligned",
    });
  });

  it("accepts any minute on Friday and Saturday, at any hour", () => {
    expect(validateBookingRequest(local("2026-08-07", "07:10"), now).ok).toBe(
      true
    );
    expect(validateBookingRequest(local("2026-08-08", "23:45"), now).ok).toBe(
      true
    );
  });

  it("holds the line on notice and horizon", () => {
    expect(validateBookingRequest(local("2026-08-03", "10:00"), now)).toEqual({
      ok: false,
      reason: "too_soon",
    });
    expect(validateBookingRequest(local("2026-08-11", "17:00"), now)).toEqual({
      ok: false,
      reason: "too_far",
    });
  });

  it("refuses a time that overlaps an existing meeting", () => {
    const busy = [busyAt("2026-08-04", "18:00")];

    expect(validateBookingRequest(local("2026-08-04", "18:00"), now, busy)).toEqual(
      { ok: false, reason: "time_taken" }
    );
    // A meeting that ends exactly when the busy window opens still fits.
    expect(
      validateBookingRequest(local("2026-08-04", "17:30"), now, busy).ok
    ).toBe(true);
    expect(
      validateBookingRequest(local("2026-08-04", "18:30"), now, busy).ok
    ).toBe(true);
  });

  it("refuses a partial overlap on an open day, where starts are not aligned", () => {
    const busy = [busyAt("2026-08-07", "20:00")];

    expect(
      validateBookingRequest(local("2026-08-07", "19:45"), now, busy)
    ).toEqual({ ok: false, reason: "time_taken" });
  });

  it("refuses an instant that is not a whole minute", () => {
    const odd = new Date(local("2026-08-04", "17:00").getTime() + 30_000);

    expect(validateBookingRequest(odd, now)).toEqual({
      ok: false,
      reason: "invalid_time",
    });
  });
});

describe("resolveLocalBooking", () => {
  it("turns a typed weekend date and time into a UTC instant", () => {
    expect(resolveLocalBooking("2026-08-07", "21:15", now)).toEqual({
      ok: true,
      startsAt: "2026-08-07T18:15:00.000Z",
      endsAt: "2026-08-07T18:45:00.000Z",
    });
  });

  it("rejects malformed input rather than guessing", () => {
    expect(resolveLocalBooking("07/08/2026", "21:15", now)).toEqual({
      ok: false,
      reason: "invalid_time",
    });
    expect(resolveLocalBooking("2026-08-07", "9:15", now)).toEqual({
      ok: false,
      reason: "invalid_time",
    });
  });

  it("applies the same window rule to a typed weekday time", () => {
    expect(resolveLocalBooking("2026-08-04", "09:00", now)).toEqual({
      ok: false,
      reason: "outside_window",
    });
  });
});

describe("buildBookingWeek", () => {
  const week = buildBookingWeek(now);

  it("offers half-hour slots from 16:00 to 21:30 on a full weekday", () => {
    const tuesday = week.days.find((day) => day.date === "2026-08-04");

    expect(tuesday?.kind).toBe("slots");
    if (tuesday?.kind !== "slots") throw new Error("expected a slot day");
    expect(tuesday.slots).toHaveLength(12);
    expect(tuesday.slots[0]?.label).toBe("16:00");
    expect(tuesday.slots.at(-1)?.label).toBe("21:30");
    expect(tuesday.weekdayLabel).toBe("יום שלישי");
  });

  it("keeps today's remaining slots and drops the ones inside the notice period", () => {
    const later = buildBookingWeek(new Date("2026-08-04T15:10:00.000Z")); // 18:10 local
    const today = later.days.find((day) => day.date === "2026-08-04");

    if (today?.kind !== "slots") throw new Error("expected a slot day");
    expect(today.slots[0]?.label).toBe("20:30");
  });

  it("drops a weekday entirely once nothing is left on it", () => {
    const late = buildBookingWeek(new Date("2026-08-04T19:00:00.000Z")); // 22:00 local

    expect(late.days.some((day) => day.date === "2026-08-04")).toBe(false);
  });

  it("marks Friday and Saturday as open days instead of listing slots", () => {
    const open = openDaysOf(week).map((day) => day.date);

    expect(open).toEqual(["2026-08-07", "2026-08-08"]);
    expect(open.every((date) => isOpenDay(new Date(`${date}T12:00:00Z`).getUTCDay()))).toBe(
      true
    );
  });

  it("shows what is already taken on an open day", () => {
    const withBusy = buildBookingWeek(now, [busyAt("2026-08-07", "20:00")]);
    const friday = openDaysOf(withBusy).find((day) => day.date === "2026-08-07");

    expect(friday?.busy.map((entry) => entry.label)).toEqual(["20:00–20:30"]);
  });

  it("never offers a taken slot", () => {
    const withBusy = buildBookingWeek(now, [busyAt("2026-08-04", "18:00")]);
    const tuesday = withBusy.days.find((day) => day.date === "2026-08-04");

    if (tuesday?.kind !== "slots") throw new Error("expected a slot day");
    expect(tuesday.slots.map((slot) => slot.label)).not.toContain("18:00");
    expect(tuesday.slots).toHaveLength(11);
  });

  it("stops exactly one week out", () => {
    const dates = week.days.map((day) => day.date);

    // Monday the 10th is inside the horizon only until 09:00, before the window opens.
    expect(dates[0]).toBe("2026-08-03");
    expect(dates.at(-1)).toBe("2026-08-09");
    expect(
      week.days.every((day) =>
        day.kind === "slots"
          ? day.slots.every(
              (slot) =>
                new Date(slot.startsAt).getTime() <=
                now.getTime() + 7 * 24 * 60 * 60_000
            )
          : true
      )
    ).toBe(true);
  });

  it("reports an empty week rather than an empty grid", () => {
    const fullyBusy = buildBookingWeek(now, [
      {
        startsAt: now.toISOString(),
        endsAt: new Date(now.getTime() + 8 * 24 * 60 * 60_000).toISOString(),
      },
    ]);

    expect(fullyBusy.empty).toBe(true);
    expect(fullyBusy.days).toHaveLength(0);
  });
});
