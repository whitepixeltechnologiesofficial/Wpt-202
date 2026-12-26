// S-31 / S-32 Missions: to stop an alarm, or to save a protected change (FR-AL-13).
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';

import { rules } from '../../../config/rules';
import { applyPendingChange, canSnooze, cancelPendingChange, completeMission, haptic, pendingChange, skipOwedMission, snoozeAlarm, snoozeMode } from '../../services';
import { t } from '../../text';
import { AppText, Card, LinkButton, Screen, SecondaryButton } from '../../ui/components';
import { clockText } from '../../ui/format';
import { useApp } from '../../ui/hooks/useApp';
import { MathsMission } from '../../ui/mission/MathsMission';
import { recall, remember } from '../../ui/mission/progress';
import { ShakeMission } from '../../ui/mission/ShakeMission';
import { spacing } from '../../ui/theme';
import { showProblem } from '../(tabs)/alarms';

export default function MissionScreen() {
  const app = useApp();
  const router = useRouter();
  const ring = app.ring;
  // What was true when the mission opened stays on screen until it closes.
  const [protectedAlarm] = useState(() => (ring ? null : pendingChange()));
  const progressKey = ring ? `ring ${ring.id}` : null;
  const [useMaths, setUseMaths] = useState(() => recall(progressKey, 'switched to maths', () => false));
  const finished = useRef(false);

  const leave = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/alarms')), [router]);

  const done = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    void haptic('success');
    if (!protectedAlarm) return void completeMission();
    void applyPendingChange().then((result) => {
      if (result !== 'saved') showProblem(result);
      leave();
    });
  }, [protectedAlarm, leave]);

  const cancel = useCallback(() => {
    cancelPendingChange();
    leave();
  }, [leave]);

  useEffect(() => {
    if (!ring && !protectedAlarm) leave();
  }, [ring, protectedAlarm, leave]);

  useEffect(() => {
    // The back button cannot skip a ringing alarm; it cancels a protected change.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (protectedAlarm) cancel();
      return true;
    });
    return () => subscription.remove();
  }, [protectedAlarm, cancel]);

  const type = protectedAlarm ? (protectedAlarm.mission_type === 'shake' ? 'shake' : 'maths') : ring?.missionType;
  if (!type) return <Screen mode="night">{null}</Screen>;
  const level = (protectedAlarm ? protectedAlarm.level : ring?.level) ?? rules.alarms.defaultMathsLevel;
  const count = (protectedAlarm ? protectedAlarm.count : ring?.count) ?? rules.alarms.defaultMathsProblems;
  const shake = type === 'shake' && !useMaths;
  const fallback = rules.alarms.shakeFallback;
  const snoozeHere = ring !== null && !protectedAlarm && app.platform === 'iphone' && snoozeMode() === 'B' && canSnooze(ring);

  return (
    <Screen mode="night" center>
      <View style={{ alignItems: 'center', gap: spacing.xs }}>
        <AppText tone="muted">{protectedAlarm ? clockText(protectedAlarm.time) : clockText(app.now)}</AppText>
        <AppText variant="heading" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {t(protectedAlarm ? 'mission.protectedTitle' : shake ? 'mission.shakeTitle' : 'mission.mathsTitle')}
        </AppText>
        {ring?.state === 'snoozed' && ring.snoozeUntil ? <AppText tone="accent">{t('alarmRinging.snoozedUntil', { time: clockText(Date.parse(ring.snoozeUntil)) })}</AppText> : null}
      </View>
      {protectedAlarm ? <Card><AppText>{t('alarm.protectedChange')}</AppText></Card> : null}
      {ring?.state === 'owed' ? <Card><AppText>{t('mission.owed')}</AppText></Card> : null}
      {shake ? (
        <ShakeMission
          progressKey={progressKey}
          total={level}
          onDone={done}
          onMaths={() => {
            remember(progressKey, 'switched to maths', true);
            setUseMaths(true);
          }}
        />
      ) : (
        <MathsMission progressKey={progressKey} level={useMaths ? fallback.level : level} count={useMaths ? fallback.count : count} onDone={done} />
      )}
      {snoozeHere && ring ? <SecondaryButton label={t('alarmRinging.snooze', { count: rules.alarms.snoozeCount - ring.snoozes })} onPress={() => void snoozeAlarm()} /> : null}
      {ring?.state === 'owed' ? <LinkButton tone="muted" label={t('mission.skip')} onPress={() => void skipOwedMission()} /> : null}
      {protectedAlarm ? <LinkButton tone="muted" label={t('mission.cancelChange')} onPress={cancel} /> : null}
    </Screen>
  );
}
