import { bookDiscoveryMeeting } from "./actions";
import {
  buildBookingWeek,
  openDaysOf,
  weekdayWindowEndHour,
  weekdayWindowStartHour,
  type BookingSlotDay,
  type BusyWindow,
} from "./meeting-availability";

/**
 * The whole scheduling conversation, on one screen.
 *
 * A Server Component on purpose. The times are drawn from `now` and from what is already
 * taken, both of which only the server knows, and every option here is a real submit —
 * so there is no state to hydrate, no clock to disagree about, and the screen works
 * before any JavaScript arrives.
 */
export function MeetingBookingPanel({
  projectId,
  busy,
  now,
  idempotencyKeys,
}: {
  readonly projectId: string;
  readonly busy: readonly BusyWindow[];
  readonly now: Date;
  /** One per form: a submit must not be able to replay the other form's booking. */
  readonly idempotencyKeys: readonly [string, string];
}) {
  const week = buildBookingWeek(now, busy);
  const openDays = openDaysOf(week);
  const slotDays = week.days.filter(
    (day): day is BookingSlotDay => day.kind === "slots"
  );

  if (week.empty) {
    return (
      <div className="meeting-booking-empty">
        <p>
          כל המועדים בשבוע הקרוב תפוסים. אנחנו פותחים שבוע נוסף כל יום, אז אפשר
          לחזור מחר ולבחור מועד.
        </p>
      </div>
    );
  }

  return (
    <div className="meeting-booking">
      {slotDays.length > 0 && (
        <form action={bookDiscoveryMeeting} className="meeting-booking-form">
          <input type="hidden" name="mode" value="slot" />
          <input type="hidden" name="projectId" value={projectId} />
          <input
            type="hidden"
            name="idempotencyKey"
            value={idempotencyKeys[0]}
          />
          <p className="meeting-booking-hint">
            ראשון עד חמישי, בין {weekdayWindowStartHour}:00 ל־
            {weekdayWindowEndHour}:00. הפגישה נמשכת חצי שעה.
          </p>
          {slotDays.map((day) => (
            <fieldset key={day.date} className="meeting-day">
              <legend>
                <strong>{day.weekdayLabel}</strong>
                <span>{day.dateLabel}</span>
              </legend>
              <div className="meeting-slot-row">
                {day.slots.map((slot) => (
                  <label key={slot.startsAt} className="meeting-slot">
                    <input
                      type="radio"
                      name="startsAt"
                      value={slot.startsAt}
                      required
                    />
                    <span>{slot.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <button type="submit" className="portal-primary-action">
            קביעת הפגישה
          </button>
        </form>
      )}

      {openDays.length > 0 && (
        <form action={bookDiscoveryMeeting} className="meeting-booking-form">
          <input type="hidden" name="mode" value="time" />
          <input type="hidden" name="projectId" value={projectId} />
          <input
            type="hidden"
            name="idempotencyKey"
            value={idempotencyKeys[1]}
          />
          <p className="meeting-booking-hint">
            בשישי ובשבת אנחנו פנויים בכל שעה — אפשר פשוט לכתוב את השעה שנוחה לך.
          </p>
          <div className="meeting-free-time">
            <label>
              <span>יום</span>
              <select name="localDate" defaultValue={openDays[0]?.date}>
                {openDays.map((day) => (
                  <option key={day.date} value={day.date}>
                    {day.weekdayLabel}, {day.dateLabel}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>שעה</span>
              <input type="time" name="localTime" required />
            </label>
            <button type="submit" className="portal-secondary-action">
              קביעת הפגישה
            </button>
          </div>
          {openDays.some((day) => day.busy.length > 0) && (
            <div className="meeting-busy">
              <p>השעות שכבר תפוסות:</p>
              <ul>
                {openDays
                  .filter((day) => day.busy.length > 0)
                  .map((day) => (
                    <li key={day.date}>
                      {day.weekdayLabel}:{" "}
                      {day.busy.map((entry) => entry.label).join(", ")}
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
