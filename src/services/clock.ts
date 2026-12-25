/**
 * The one place that reads the time. In the web preview and dev builds the clock can be moved
 * forward, so a whole night can be tried in seconds. In a release build the offset is always 0.
 */
let offsetMs = 0;

export const clock = {
  now: (): number => Date.now() + offsetMs,
  offset: (): number => offsetMs,
  /** Preview and dev builds only. */
  setOffset(value: number): void {
    offsetMs = value;
  },
};

/** Minutes east of UTC at that moment (it can change over the year). */
export const offsetMinutesAt = (at: number): number => -new Date(at).getTimezoneOffset();
