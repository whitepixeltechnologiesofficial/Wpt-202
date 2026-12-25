import { rules } from '../../config/rules';
import { nextRing } from '../../src/domain/alarmSchedule';
import { toRule } from '../../src/services/alarms';
import { resolveRoute } from '../../src/services/route';
import { app, at, freshPhone, now, relaunch, snap } from './phone';

const first = () => snap().alarms[0] as NonNullable<ReturnType<typeof snap>['alarms'][0]>;

describe('Alarms (PRD 9.7)', () => {
  test('AC-ON-2: set-up creates the first alarm with the defaults', async () => {
    const phone = await freshPhone('android', '2026-12-26T18:00:00');
    expect(first()).toMatchObject({ time: '07:00', mission_type: 'maths', level: 2, count: 2, snooze_on: false, sound: 'morning-bell' });
    expect(phone.alarms[0]?.nextAt).toBe(at('2026-12-27T07:00:00'));
  });

  test('saving set-up twice does not make a second alarm', async () => {
    await freshPhone('android', '2026-12-26T18:00:00', false);
    await app.saveFirstTimes('23:00', '07:00', true);
    await app.saveFirstTimes('22:00', '06:00', true);
    expect(snap().alarms).toHaveLength(1);
    expect(first().time).toBe('06:00');
    expect(snap().settings.window_start).toBe('18:00');
  });

  test('AC-AL-7: switching off a 7 am alarm at 5 am needs the mission first', async () => {
    const phone = await freshPhone('android', '2026-12-27T05:00:00');
    expect(await app.changeAlarm(first().id, { ...first(), enabled: false })).toBe('mission_needed');
    expect(first().enabled).toBe(true);
    expect(await app.applyPendingChange()).toBe('saved');
    expect(first().enabled).toBe(false);
    expect(phone.alarms).toHaveLength(0);
  });

  test('AC-AL-12: 13 hours ahead it switches off freely', async () => {
    await freshPhone('android', '2026-12-26T18:00:00');
    expect(await app.changeAlarm(first().id, { ...first(), enabled: false })).toBe('saved');
  });

  test('AC-AL-13 and the other protected changes within 12 hours', async () => {
    await freshPhone('android', '2026-12-26T23:00:00'); // a Saturday
    const hard = { ...first(), level: 3 };
    expect(await app.changeAlarm(hard.id, hard)).toBe('saved'); // harder is free
    const blocked: Partial<typeof hard>[] = [
      { level: 1 }, { count: 1 }, { mission_type: 'shake', level: 100, count: null }, { snooze_on: true },
      { time: '07:30' }, { repeat_days: [1, 2, 3, 4, 5, 6] },
    ];
    for (const change of blocked) {
      expect(await app.changeAlarm(hard.id, { ...hard, ...change })).toBe('mission_needed');
      app.cancelPendingChange();
    }
    expect(await app.changeAlarm(hard.id, app.withNextSkipped(hard, true))).toBe('mission_needed');
    expect(await app.changeAlarm(hard.id, null)).toBe('mission_needed');
    for (const free of [{ time: '06:30' }, { label: 'Work' }, { sound: 'birdsong' }, { vibration: false }]) {
      expect(await app.changeAlarm(hard.id, { ...first(), ...free })).toBe('saved');
    }
  });

  test('AC-AL-14: unticking tomorrow at 11 pm needs the mission', async () => {
    await freshPhone('android', '2026-12-25T23:00:00'); // Friday
    expect(await app.changeAlarm(first().id, { ...first(), repeat_days: [0, 1, 2, 3, 4, 5] })).toBe('mission_needed');
  });

  test('skip next leaves out one ring and then carries on', async () => {
    const phone = await freshPhone('android', '2026-12-26T12:00:00');
    expect(await app.changeAlarm(first().id, app.withNextSkipped(first(), true))).toBe('saved');
    expect(phone.alarms[0]?.nextAt).toBe(at('2026-12-28T07:00:00'));
    phone.passTo(at('2026-12-27T12:00:00'));
    await app.refresh();
    expect(snap().ring).toBeNull();
    expect(first().skip_next).toBe(false);
  });

  test('AC-AL-6: two snoozes, then none; editing is locked meanwhile', async () => {
    const phone = await freshPhone('android', '2026-12-26T12:00:00');
    await app.changeAlarm(first().id, { ...first(), snooze_on: true });
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    for (let i = 0; i < rules.alarms.snoozeCount; i += 1) {
      expect(app.canSnooze(snap().ring as never)).toBe(true);
      await app.snoozeAlarm();
      expect(snap().ring?.state).toBe('snoozed');
      expect(await app.changeAlarm(first().id, null)).toBe('locked');
      phone.passTo(now() + 5 * 60_000);
      await app.refresh();
      expect(snap().ring?.state).toBe('ringing');
    }
    expect(app.canSnooze(snap().ring as never)).toBe(false);
    await app.completeMission();
    expect(snap().ring).toBeNull();
  });

  test('a snoozed mission scores 5 for waking up', async () => {
    const phone = await freshPhone('android', '2026-12-26T12:00:00');
    await app.changeAlarm(first().id, { ...first(), snooze_on: true });
    phone.passTo(at('2026-12-26T23:00:00'));
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.snoozeAlarm();
    phone.passTo(now() + 5 * 60_000);
    await app.refresh();
    await app.completeMission();
    const view = await app.getReport(snap().pendingReportId as string);
    expect(view?.night.parts?.wakeUp).toBe(5);
  });

  test('FR-AL-05: opening the app while ringing goes straight to the mission', async () => {
    const phone = await freshPhone('android', '2026-12-26T18:00:00');
    phone.passTo(at('2026-12-27T07:01:00'));
    await relaunch(phone);
    expect(resolveRoute(snap(), false)?.path).toBe('/alarm/mission');
  });

  test('FR-AL-29: an alarm during focus does not interrupt focus', async () => {
    const phone = await freshPhone('android', '2026-12-27T06:50:00');
    await app.startFocus(25);
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    expect(snap().ring).not.toBeNull();
    phone.passTo(now() + 60_000);
    await app.completeMission();
    expect(snap().focus?.status).toBe('running');
  });

  test('no more than 5 alarms, and no duplicates', async () => {
    await freshPhone('android', '2026-12-26T12:00:00');
    for (const time of ['08:00', '09:00', '10:00', '11:00']) {
      expect(await app.changeAlarm(time, { ...app.newAlarm(time), id: time })).toBe('saved');
    }
    expect(await app.changeAlarm('x', { ...app.newAlarm('12:00'), id: 'x' })).toBe('limit');
    expect(await app.changeAlarm('08:00', { ...app.newAlarm('09:00'), id: '08:00' })).toBe('duplicate');
  });

  test('alarms keep their clock time across a daylight-saving change', () => {
    const rule = { ...toRule(app.newAlarm('07:00')) };
    const start = at('2026-12-26T12:00:00');
    for (let day = 0, t = start; day < 30; day += 1) {
      t = nextRing(rule, t) as number;
      expect(new Date(t).getHours()).toBe(7);
    }
  });
});

describe('Delete all data (FR-PR-04, AC-PR-2)', () => {
  test('works during a night: nothing rings later and the app starts fresh', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    await app.deleteEverything();
    expect(phone.alarms).toHaveLength(0);
    expect(phone.session).toBeNull();
    expect([...phone.shown.keys()].filter((id) => id.startsWith('n03'))).toHaveLength(0);
    expect(resolveRoute(snap(), false)?.path).toBe('/onboarding');
    phone.passTo(at('2026-12-27T08:00:00'));
    expect(phone.ringing).toBeNull();
    expect(snap().home.scene.stars).toHaveLength(0);
  });
});

describe('Ads (9.12)', () => {
  test('none on the install day or the next two days, then one a day', async () => {
    const phone = await freshPhone('android', '2026-12-20T23:00:00');
    const results: boolean[] = [];
    for (let day = 20; day < 25; day += 1) {
      phone.passTo(at(`2026-12-${day}T23:00:00`));
      await app.startNight('night');
      phone.lock();
      phone.passTo(at(`2026-12-${day + 1}T07:00:00`));
      await app.refresh();
      await app.completeMission();
      const id = snap().pendingReportId as string;
      const allowed = await app.adAllowed(id);
      results.push(allowed);
      if (allowed) {
        await app.adWasShown();
        expect(await app.adAllowed(id)).toBe(false);
      }
      await app.closeReport();
    }
    expect(results).toEqual([false, false, true, true, true]); // days 21, 22, 23, 24, 25
  });
});

describe('Blocking lists', () => {
  test('FR-BL-03: apps that must always open are not offered', async () => {
    const phone = await freshPhone('android', '2026-12-26T12:00:00');
    expect((await app.getBlockingData()).apps.map((a) => a.packageName)).toEqual(['com.chat']);
    await app.saveBlockList('focus', ['com.chat']);
    await app.startFocus(25);
    expect(phone.session?.blocked).toEqual(['com.chat']);
  });
});
