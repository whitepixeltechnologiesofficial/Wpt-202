// iPhone rules with SW-01 on (locking can be told apart from switching apps). The switch is off
// until check FC-2 passes on a real iPhone, so these run against the domain directly.
import { evaluateFocus } from '../../src/domain/focusSession';
import { evaluateNight } from '../../src/domain/nightSession';
import type { NightInput } from '../../src/domain/nightSession';
import { focusRules, nightRules } from '../../src/services/ruleSets';

const MIN = 60_000;
const HOUR = 60 * MIN;
const night = (over: Partial<NightInput>): NightInput => ({
  kind: 'night', platform: 'iphone', lockDetection: true, startAt: 0, now: 8 * HOUR + 5 * MIN, events: [],
  monitored: false, rings: [{ at: 8 * HOUR, doneAt: 8 * HOUR + 5 * MIN, stoppedAt: null, snoozes: 0 }],
  hasEndingAlarm: false, wakePoint: 8 * HOUR, awakeAt: null, rules: nightRules, ...over,
});

test('AC-FO-1 on iPhone: locked throughout gives a bloom', () => {
  const result = evaluateFocus({
    platform: 'iphone', startAt: 0, plannedMin: 25, now: 26 * MIN, monitored: false, answer: null, gaveUpAt: null,
    events: [{ at: 5000, type: 'leave' }, { at: 5400, type: 'lock' }, { at: 26 * MIN, type: 'return' }], rules: focusRules,
  });
  expect(result.status).toBe('completed');
  expect(result.endAt).toBe(25 * MIN);
});

test('a night with the app left open and no monitor is not a night of phone use', () => {
  const result = evaluateNight(night({ platform: 'android', monitored: false, events: [] }));
  expect(result.use).toHaveLength(0);
  expect(result.pickups).toHaveLength(0);
});

test('AC-NI-12: closed by the system mid-night asks S-42, also when opened after the alarm', () => {
  for (const at of [8 * HOUR + 2 * MIN, 5 * HOUR]) {
    const result = evaluateNight(night({ events: [{ at: 1000, type: 'leave' }, { at: 1400, type: 'lock' }, { at, type: 'cold_start' }] }));
    expect(result.questionNeeded).toBe(true);
    expect(result.pickups).toHaveLength(0);
  }
});

test('locked all night and opened in the morning: no question, no pickup', () => {
  const result = evaluateNight(night({ events: [{ at: 1000, type: 'leave' }, { at: 1400, type: 'lock' }, { at: 8 * HOUR + MIN, type: 'return' }] }));
  expect(result.questionNeeded).toBe(false);
  expect(result.pickups).toHaveLength(0);
});

test('AC-NI-16: home screen, then lock, opened at 7 am: no pickup, but S-42 is asked', () => {
  const result = evaluateNight(night({ events: [{ at: 1000, type: 'leave' }, { at: 8 * HOUR + MIN, type: 'return' }] }));
  expect(result.pickups).toHaveLength(0);
  expect(result.questionNeeded).toBe(true);
});

test('leaving for a minute and coming back at night is one pickup', () => {
  const result = evaluateNight(night({
    events: [{ at: HOUR, type: 'leave' }, { at: HOUR + MIN, type: 'return' }, { at: HOUR + MIN + 1000, type: 'leave' }, { at: HOUR + MIN + 1400, type: 'lock' }],
  }));
  expect(result.pickups).toHaveLength(1);
  expect(result.questionNeeded).toBe(false);
});
