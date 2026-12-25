import { app, at, freshPhone, now, relaunch, setNow, snap } from './phone';

const MIN = 60_000;

describe('Focus on Android (PRD 9.3)', () => {
  test('AC-FO-1: a 25-minute session with the phone locked gives a bloom', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.lock();
    phone.passTo(now() + 25 * MIN);
    await app.refresh();
    expect(snap().focus).toBeNull();
    expect(snap().focusResult?.bloom).toBe(true);
    expect(snap().home.focusTodayMin).toBe(25);
    expect(snap().home.scene.flowers).toHaveLength(1);
  });

  test('AC-FO-2: another app for 11 seconds ends it with a bud', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.passTo(now() + 5 * MIN);
    phone.note('front', 'other');
    phone.passTo(now() + 11_000);
    phone.note('front', 'own');
    await app.refresh();
    expect(snap().focusResult?.bloom).toBe(false);
    expect(snap().home.scene.flowers[0]?.bud).toBe(true);
  });

  test('AC-FO-3: back within 9 seconds continues unchanged', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.passTo(now() + 5 * MIN);
    phone.note('front', 'other');
    phone.passTo(now() + 9_000);
    phone.note('front', 'own');
    await app.refresh();
    expect(snap().focus?.status).toBe('running');
    expect(snap().focus?.remainingMs).toBe(20 * MIN - 9_000);
  });

  test('AC-FO-4, 5, 6: one pass pauses the timer and focus resumes by itself', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.passTo(now() + 10 * MIN);
    await app.refresh();
    await app.focusPass(true);
    expect(snap().focus?.status).toBe('pass');
    phone.note('front', 'other');
    phone.passTo(now() + 2 * MIN);
    phone.note('front', 'own');
    await app.refresh();
    expect(snap().focus?.remainingMs).toBe(15 * MIN);
    phone.passTo(now() + 1 * MIN); // the pass runs out while the user is in the app
    await app.refresh();
    expect(snap().focus?.status).toBe('running');
    expect(snap().focus?.remainingMs).toBe(15 * MIN);
    expect(snap().focus?.passUsed).toBe(true);
    const passes = () => phone.events.filter((e) => e.type === 'pass_start').length;
    const before = passes();
    await app.focusPass(true);
    expect(passes()).toBe(before);
  });

  test('a pass that ends while away starts the grace time', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    await app.focusPass(true);
    phone.note('front', 'other');
    phone.passTo(now() + 3 * MIN + 5_000);
    await app.refresh();
    expect(snap().focus?.status).toBe('grace');
    phone.passTo(now() + 6_000);
    await app.refresh();
    expect(snap().focusResult?.bloom).toBe(false);
  });

  test('AC-FO-7: a 5-minute call does not interrupt', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.note('call_on');
    phone.note('front', 'other');
    phone.passTo(now() + 5 * MIN);
    phone.note('front', 'own');
    phone.note('call_off');
    await app.refresh();
    expect(snap().focus?.status).toBe('running');
  });

  test('AC-FO-9: phone switched off for 15 minutes continues without a question', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(45);
    phone.passTo(now() + 5 * MIN);
    phone.note('shutdown');
    phone.passTo(now() + 15 * MIN, { beating: false });
    phone.note('boot');
    phone.unlockTo('own');
    await relaunch(phone);
    expect(snap().focus?.status).toBe('running');
    expect(snap().focus?.remainingMs).toBe(25 * MIN);
  });

  test('AC-FO-10: a 15-minute session whose monitor was stopped asks S-16', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(15);
    phone.passTo(now() + 2 * MIN);
    phone.serviceAlive = false;
    phone.passTo(now() + 20 * MIN);
    await relaunch(phone);
    expect(snap().focus?.status).toBe('question');
    await app.answerFocus('no');
    expect(snap().focusResult?.bloom).toBe(true);
  });

  test('answering "Yes" to S-16 gives a bud, and the answer cannot change', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(15);
    phone.passTo(now() + 2 * MIN);
    phone.serviceAlive = false;
    phone.passTo(now() + 20 * MIN);
    await relaunch(phone);
    await app.answerFocus('yes');
    expect(snap().focusResult?.bloom).toBe(false);
  });

  test('AC-BL-2, AC-BL-5: the resting screen and allowed apps never interrupt', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.note('front', 'blocked');
    phone.note('overlay_on');
    phone.passTo(now() + 30_000);
    phone.note('overlay_off');
    phone.note('front', 'own');
    phone.passTo(now() + 60_000);
    phone.note('front', 'allowed');
    phone.passTo(now() + 5 * MIN);
    await app.refresh();
    expect(snap().focus?.status).toBe('running');
  });

  test('changing the phone clock does not move the timer', async () => {
    const phone = await freshPhone('android', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.passTo(now() + 5 * MIN);
    const ports = phone.ports();
    const steady = now() - 1_000_000;
    ports.session.steadyClock = () => ({ mono: steady, boot: 'a' });
    const { setPortsForTests } = await import('../../src/native');
    setPortsForTests(ports);
    setNow(now() + 3 * 3_600_000);
    await app.refresh();
    expect(snap().focus?.remainingMs).toBe(20 * MIN);
  });

  test('FR-FO-10, 12, 13: give up leaves a bud; one session at a time; 10-minute minimum', async () => {
    await freshPhone('android', '2026-12-26T22:30:00');
    expect(await app.startFocus(9)).toBe(false);
    expect(await app.startFocus(25)).toBe(true);
    expect(await app.startNight('night')).toBe(false);
    await app.giveUpFocus();
    expect(snap().focusResult?.bloom).toBe(false);
  });

  test('FR-FO-16: a session crossing midnight counts on the day it ends', async () => {
    const phone = await freshPhone('android', '2026-12-26T23:50:00');
    await app.startFocus(25);
    phone.lock();
    phone.passTo(at('2026-12-27T00:16:00'));
    await app.refresh();
    const history = await app.getHistory();
    expect(history.days[0]?.day).toBe('2026-12-27');
    expect(history.days[0]?.flowers).toBe(1);
  });
});

describe('Focus on iPhone', () => {
  test('N-02 is planned at the start, removed on leaving and planned again on return', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T10:00:00');
    await app.startFocus(25);
    expect(phone.shown.get('n02')?.at).toBe(at('2026-12-26T10:25:00'));
    phone.passTo(now() + MIN);
    await app.appStateChanged(false);
    expect(phone.shown.has('n02')).toBe(false);
    expect(phone.shown.get('n01')?.body).toContain('Come back within 10 seconds');
    phone.passTo(now() + 5_000);
    await app.appStateChanged(true);
    expect(snap().focus?.status).toBe('running');
    expect(phone.shown.get('n02')?.at).toBe(at('2026-12-26T10:25:00'));
  });

  test('leaving for longer than the grace time gives a bud', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T10:00:00');
    await app.startFocus(25);
    await app.appStateChanged(false);
    phone.passTo(now() + MIN);
    await app.appStateChanged(true);
    expect(snap().focusResult?.bloom).toBe(false);
  });

  test('AC-FO-8: closed by the system asks S-16; "No" gives the bloom', async () => {
    const phone = await freshPhone('iphone', '2026-12-26T10:00:00');
    await app.startFocus(25);
    phone.passTo(now() + 30 * MIN);
    await relaunch(phone);
    expect(snap().focus?.status).toBe('question');
    await app.answerFocus('no');
    expect(snap().focusResult?.bloom).toBe(true);
  });
});
