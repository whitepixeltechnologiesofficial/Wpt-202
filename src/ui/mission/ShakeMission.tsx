/** S-32 Shake mission (FR-AL-21, FR-AL-22). Uses the raw accelerometer, which needs no permission. */
import { Accelerometer } from 'expo-sensors';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { rules } from '../../../config/rules';
import { feedShake, newShakeState } from '../../domain/missions';
import { haptic, missionInput } from '../../services';
import { t } from '../../text';
import { AppText, LinkButton } from '../components';
import { Ring } from '../garden/Garden';
import { fontFamilies, spacing } from '../theme';
import { recall, remember } from './progress';

const READ_EVERY_MS = 40;

export function ShakeMission({ progressKey, total, onDone, onMaths }: { progressKey: string | null; total: number; onDone: () => void; onMaths: () => void }) {
  const [start] = useState(() => recall(progressKey, 'shakes', newShakeState));
  const [count, setCount] = useState(start.count);
  const [available, setAvailable] = useState(true);
  const state = useRef(start);
  const finished = useRef(false);

  useEffect(() => {
    let active = true;
    let subscription: { remove(): void } | null = null;
    void Accelerometer.isAvailableAsync().then((ok) => {
      if (!active) return;
      setAvailable(ok);
      if (!ok) return;
      Accelerometer.setUpdateInterval(READ_EVERY_MS);
      subscription = Accelerometer.addListener(({ x, y, z }) => {
        const before = state.current.count;
        state.current = feedShake(state.current, Math.hypot(x, y, z), Date.now(), rules.alarms.shakeStrengthThreshold, rules.alarms.shakeMinimumGapMs);
        if (state.current.count === before) return;
        remember(progressKey, 'shakes', state.current);
        missionInput();
        void haptic('light');
        setCount(state.current.count);
        if (state.current.count >= total && !finished.current) {
          finished.current = true;
          onDone();
        }
      });
    }).catch(() => active && setAvailable(false));
    return () => {
      active = false;
      subscription?.remove();
    };
  }, [progressKey, total, onDone]);

  return (
    <View style={{ alignItems: 'center', gap: spacing.xl }}>
      <Ring size={240} progress={count / total}>
        <AppText style={{ fontSize: 64, lineHeight: 76, fontFamily: fontFamilies.extraBold }}>{Math.min(count, total)}</AppText>
      </Ring>
      <AppText accessibilityLiveRegion="polite" variant="bodyStrong">{t('mission.shakeProgress', { current: Math.min(count, total), total })}</AppText>
      <AppText tone="muted" style={{ textAlign: 'center' }}>{t(available ? 'mission.shakeHint' : 'mission.noSensor')}</AppText>
      <LinkButton label={t('mission.shakeSwitch')} onPress={onMaths} />
    </View>
  );
}
