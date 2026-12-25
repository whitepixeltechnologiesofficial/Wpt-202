import { app, at, clockText, freshPhone, now, relaunch, removeAlarms, report, snap } from './phone';

const MIN = 60_000;

describe('Nights on Android (PRD 9.5, 9.6, 11)', () => {
  test('AC-NI-1, AC-NI-3, AC-SL-1: 11 pm to 7 am, no use: a star and 7 h 45 m', async () => {
    const phone = await freshPhone('android', '2026-12-26T22:30:00');
    expect(snap().startChoice).toBe('start');
    phone.passTo(at('2026-12-26T23:00:00'));
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    expect(snap().ring?.state).toBe('ringing');
    expect(snap().night).not.toBeNull();
    await app.completeMission();
    expect(phone.ringing).toBeNull();
    const view = await report();
    expect(view.night.star).toBe('star');
    expect(view.night.pickups).toBe(0);
    expect(view.night.estSleepMin).toBe(465);
    expect(view.night.endReason).toBe('alarm');
    // Duration 48 + regularity 20 + phone-free 20 + wake-up 10
    expect(view.night.score).toBe(98);
    expect(view.nightStreak).toBe(1);
    expect(snap().home.scene.stars).toHaveLength(1);
  });

  test('AC-SL-2 and AC-NI-4: ten minutes of use at 2 am: 7 h 35 m and a faint star', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T02:00:00'));
    phone.unlockTo('home');
    phone.passTo(at('2026-12-27T02:10:00'));
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    const view = await report();
    expect(view.night.estSleepMin).toBe(455);
    expect(view.night.pickups).toBe(1);
    expect(view.night.star).toBe('faint');
    expect(view.use[0]).toMatchObject({ kind: 'use', pickup: true });
  });

  test('AC-NI-5: a lock-screen time check is not a pickup', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T02:00:00'));
    phone.note('screen_on');
    phone.passTo(now() + MIN);
    phone.note('screen_off');
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    expect((await report()).night.pickups).toBe(0);
  });

  test('AC-NI-6: four minutes in another app during the night pass is not a pickup', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.passTo(now() + MIN);
    await app.nightPass(true);
    expect(snap().night?.passEndsAt).not.toBeNull();
    phone.note('front', 'blocked');
    phone.passTo(now() + 4 * MIN);
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    expect((await report()).night.star).toBe('star');
  });

  test('AC-NI-7: awake at 1 am earns no star, and a longer night that day still can', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.passTo(at('2026-12-27T01:00:00'));
    await app.refresh();
    expect(snap().night?.tooShortForStar).toBe(true);
    await app.imAwake();
    expect((await report()).night.star).toBe('none');
    await app.closeReport();
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    expect((await report()).night.star).toBe('star');
  });

  test('AC-NI-8: only one star per sleep day', async () => {
    const phone = await freshPhone('android', '2026-12-26T19:10:00');
    await removeAlarms();
    for (const [start, end] of [['2026-12-27T00:05:00', '2026-12-27T04:00:00'], ['2026-12-27T04:10:00', '2026-12-27T08:20:00']] as const) {
      phone.passTo(at(start));
      await app.refresh();
      expect(await app.startNight('night', snap().startChoice === 'late')).toBe(true);
      phone.lock();
      phone.passTo(at(end));
      await app.imAwake();
      await app.closeReport();
    }
    expect(snap().home.scene.stars).toHaveLength(1);
    expect(snap().home.nightStreak).toBe(1);
  });

  test('AC-NI-9: an early alarm needs its mission but the night goes on', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.changeAlarm('early', { ...app.newAlarm('23:30'), id: 'early' });
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-26T23:30:00'));
    await app.refresh();
    expect(snap().ring?.alarmId).toBe('early');
    await app.completeMission();
    expect(snap().night?.earlyAlarmDone).toBe(true);
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    expect(clockText((await report()).night.endAt)).toBe('07:00');
  });

  test('AC-NI-10: a shift worker with a 1 pm bedtime', async () => {
    const phone = await freshPhone('android', '2026-12-26T09:30:00');
    await app.updateSettings({ bedtime: '13:00' });
    await removeAlarms();
    expect(snap().startChoice).toBe('start');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-26T16:00:00'));
    await app.imAwake();
    const view = await report();
    expect(view.night.star).toBe('star');
    expect(view.night.parts?.regularity).toBe(0); // 3.5 hours from the usual 1 pm
  });

  test('AC-NI-13: monitor stopped for an hour asks S-42; "Yes" counts as one pickup', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T02:00:00'));
    phone.serviceAlive = false;
    phone.passTo(at('2026-12-27T03:00:00'));
    phone.serviceAlive = true;
    phone.note('service_missing');
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    expect(snap().night?.needsAnswer).toBe(true);
    expect(snap().pendingReportId).toBeNull();
    await app.answerNight('yes');
    const view = await report();
    expect(view.night.star).toBe('faint');
    expect(view.scoringPickups).toBe(1);
    expect(view.night.parts?.phoneFree).toBe(10);
  });

  test('AC-NI-14: phone switched off for two hours: no question, no pickup', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T01:00:00'));
    phone.note('shutdown');
    phone.passTo(at('2026-12-27T03:00:00'), { beating: false });
    phone.note('boot');
    phone.passTo(at('2026-12-27T07:00:00'));
    await relaunch(phone);
    await app.completeMission();
    expect(snap().night).toBeNull();
    expect((await report()).night.star).toBe('star');
  });

  test('AC-NI-17: late start is a normal night, but not part of the usual bedtime', async () => {
    const phone = await freshPhone('android', '2026-12-27T04:30:00');
    await removeAlarms();
    await app.changeAlarm('noon', { ...app.newAlarm('11:30'), id: 'noon' });
    expect(snap().startChoice).toBe('late');
    await app.startNight('night', true);
    phone.lock();
    phone.passTo(at('2026-12-27T11:30:00'));
    await app.refresh();
    await app.completeMission();
    const view = await report();
    expect(view.night.star).toBe('star');
    expect(view.night.lateStart).toBe(true);
    expect(snap().settings.bedtime).toBe('23:00');
  });

  test('AC-NI-18: a 20-minute nap ends with its alarm and changes nothing else', async () => {
    const phone = await freshPhone('android', '2026-12-26T14:00:00');
    expect(snap().startChoice).toBe('nap_only');
    await app.changeAlarm('nap', { ...app.newAlarm('14:20'), id: 'nap', repeat_days: [] });
    await app.startNight('nap');
    phone.lock();
    phone.passTo(at('2026-12-26T14:20:00'));
    await app.refresh();
    await app.completeMission();
    const view = await report();
    expect(view.night.kind).toBe('nap');
    expect(view.night.score).toBeNull();
    expect(snap().home.scene.stars).toHaveLength(0);
    expect((await app.getHistory()).days[0]?.nights[0]?.minutes).toBe(20);
    expect(snap().alarms.find((a) => a.id === 'nap')?.enabled).toBe(false); // it was a one-time alarm
  });

  test('AC-NI-19: at 2 pm only a nap is offered', async () => {
    await freshPhone('android', '2026-12-26T14:00:00');
    expect(snap().startChoice).toBe('nap_only');
  });

  test('AC-NI-20: a 20-minute internet call is not a pickup', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.note('front', 'other');
    phone.note('call_on');
    phone.passTo(now() + 20 * MIN);
    phone.note('call_off');
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    expect((await report()).night.pickups).toBe(0);
  });

  test('AC-NI-21: no alarm: the first unlock after the wake point ends the night', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await removeAlarms();
    await app.startNight('night');
    expect(snap().night?.noAlarmSoon).toBe(true);
    phone.lock();
    phone.passTo(at('2026-12-27T09:00:00'));
    phone.unlockTo('other');
    phone.passTo(at('2026-12-27T09:20:00'));
    await app.refresh();
    const view = await report();
    expect(view.night.endReason).toBe('wake_point');
    expect(clockText(view.night.endAt)).toBe('09:00');
    expect(view.night.pickups).toBe(0);
    expect(view.night.estSleepMin).toBe(585);
    await app.closeReport();
    expect(await app.startFocus(25)).toBe(true);
  });

  test('AC-NI-23: a nap with no alarm ends after 4 hours', async () => {
    const phone = await freshPhone('android', '2026-12-26T14:00:00');
    await removeAlarms();
    await app.startNight('nap');
    phone.lock();
    phone.passTo(at('2026-12-26T22:30:00'));
    await app.refresh();
    expect(clockText((await report()).night.endAt)).toBe('18:00');
    await app.closeReport();
    expect(await app.startNight('night')).toBe(true);
  });

  test('a forgotten night ends by itself after 14 hours', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T14:00:00')); // the alarm rang from 7:00 and nobody woke
    await app.refresh();
    const view = await report();
    expect(view.night.endReason).toBe('auto');
    expect(clockText(view.night.endAt)).toBe('13:00');
    expect(snap().ring).toBeNull();
  });

  test('rest nights keep a streak for two missed days and then it resets (11.4)', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    const night = async (day: number) => {
      phone.passTo(at(`2026-12-${day}T23:00:00`));
      await app.refresh();
      if (snap().ring) await app.completeMission();
      await app.startNight('night');
      phone.lock();
      phone.passTo(at(`2026-12-${day + 1}T07:00:00`));
      await app.refresh();
      await app.completeMission();
      await app.closeReport();
    };
    await night(26);
    await night(27);
    expect(snap().home.nightStreak).toBe(2);
    phone.passTo(at('2026-12-31T12:00:00'));
    await app.refresh();
    expect(snap().home.nightStreak).toBe(2); // 29 and 30 were rest nights
    expect(snap().home.showNoNight).toBe(true);
    phone.passTo(at('2027-01-01T12:00:00'));
    await app.refresh();
    expect(snap().home.nightStreak).toBe(0);
    expect((await app.getHistory()).nightStreak.best).toBe(2);
  });

  test('seven stars unlock The Sprout, once', async () => {
    const phone = await freshPhone('android', '2026-12-10T23:00:00');
    for (let day = 10; day < 17; day += 1) {
      phone.passTo(at(`2026-12-${day}T23:00:00`));
      await app.startNight('night');
      phone.lock();
      phone.passTo(at(`2026-12-${day + 1}T07:00:00`));
      await app.refresh();
      await app.completeMission();
      if (day < 16) expect(snap().celebrate).toBeNull();
      await app.closeReport();
    }
    expect(snap().celebrate).toBe('sprout');
    await app.closeCelebration();
    expect(snap().celebrate).toBeNull();
    expect(snap().home.scene.constellations).toEqual(['sprout']);
  });

  test('FR-SL-06: a correction changes the score but never the star', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:00:00');
    await app.startNight('night');
    phone.lock();
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.refresh();
    await app.completeMission();
    const id = snap().pendingReportId as string;
    expect(await app.correctTimes(id, at('2026-12-27T01:00:00'), at('2026-12-27T07:00:00'))).toBe(true);
    const view = await report();
    expect(view.night.estSleepMin).toBe(360);
    expect(view.night.parts?.duration).toBe(38);
    expect(view.night.score).toBe(88);
    expect(view.night.star).toBe('star');
  });

  test('the reminder: planned before bedtime, and a tap starts the night', async () => {
    const phone = await freshPhone('android', '2026-12-26T18:00:00');
    expect(phone.shown.get('n03-0')?.at).toBe(at('2026-12-26T22:45:00'));
    phone.passTo(at('2026-12-26T22:45:00'));
    phone.reminderTapped = true;
    await app.appStateChanged(true);
    expect(snap().night?.kind).toBe('night');
    expect(phone.shown.has('n03-0')).toBe(false);
  });

  test('the reminder during focus or a nap only shows a message', async () => {
    const phone = await freshPhone('android', '2026-12-26T22:40:00');
    await app.startFocus(25);
    phone.reminderTapped = true;
    await app.appStateChanged(true);
    expect(snap().notice).toBe('reminderDuringFocus');
    expect(snap().night).toBeNull();
  });
});

describe('Nights on iPhone', () => {
  test('SW-01 off: S-42 is asked every night and decides the star (FR-NI-11)', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T23:00:00');
    await app.startNight('night');
    await app.appStateChanged(false);
    phone.passTo(at('2026-12-27T07:00:00'));
    await app.appStateChanged(true);
    expect(snap().ring?.state).toBe('ringing'); // straight to the mission (FR-AL-15)
    await app.completeMission();
    expect(snap().night?.needsAnswer).toBe(true);
    await app.answerNight('no');
    const view = await report();
    expect(view.night.star).toBe('star');
    expect(view.night.estSleepMin).toBe(465);
  });

  test('AC-NI-22: no alarm, app opened at noon: wake time is 10 am', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T23:00:00');
    await removeAlarms();
    await app.startNight('night');
    await app.appStateChanged(false);
    phone.passTo(at('2026-12-27T12:00:00'));
    await app.appStateChanged(true);
    await app.answerNight('no');
    const view = await report();
    expect(view.night.endReason).toBe('wake_point');
    expect(new Date(view.wakeAt).getHours()).toBe(10);
  });

  test('AC-AL-9: Stop at 7:00, mission at 7:10 scores 10; at 7:45 scores 0', async () => {
    for (const [done, points] of [['07:10', 10], ['07:45', 0]] as const) {
      const phone = await freshPhone('iphone', '2026-12-26T23:00:00');
      await app.startNight('night');
      await app.appStateChanged(false);
      phone.passTo(at('2026-12-27T07:00:00'));
      phone.pressStop();
      phone.passTo(at(`2026-12-27T${done}:00`));
      await app.appStateChanged(true);
      expect(snap().ring?.state).toBe('owed');
      await app.completeMission();
      await app.answerNight('no');
      const view = await report();
      expect(clockText(view.night.endAt)).toBe('07:00');
      expect(view.night.endReason).toBe('alarm_stop_no_mission');
      expect(view.night.parts?.wakeUp).toBe(points);
    }
  });

  test('AC-AL-11: Stop on a 12:30 am alarm only stops the alarm', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T23:00:00');
    await app.changeAlarm('early', { ...app.newAlarm('00:30'), id: 'early' });
    await app.startNight('night');
    await app.appStateChanged(false);
    phone.passTo(at('2026-12-27T00:30:00'));
    phone.pressStop();
    phone.passTo(at('2026-12-27T00:40:00'));
    await app.appStateChanged(true);
    expect(snap().ring).toBeNull();
    expect(snap().night?.earlyAlarmDone).toBe(true);
  });

  test('I-14: if Stop could not be recorded, the ring time is used', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T23:00:00');
    phone.recordsStop = false;
    await app.startNight('night');
    await app.appStateChanged(false);
    phone.passTo(at('2026-12-27T07:00:00'));
    phone.pressStop();
    phone.passTo(at('2026-12-27T07:20:00'));
    await app.appStateChanged(true);
    await app.completeMission();
    await app.answerNight('no');
    expect(clockText((await report()).night.endAt)).toBe('07:00');
  });
});
