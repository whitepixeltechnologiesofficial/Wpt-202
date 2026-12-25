// S-30 inside the app. Android has its own native version over the lock screen; the preview uses this one.
import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { rules } from '../../../config/rules';
import { canSnooze, snoozeAlarm } from '../../services';
import { t } from '../../text';
import { AppText, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { clockText } from '../../ui/format';
import { StarPicture } from '../../ui/garden/Garden';
import { useApp } from '../../ui/hooks/useApp';
import { spacing } from '../../ui/theme';

export default function RingingScreen() {
  const app = useApp();
  const router = useRouter();
  const ring = app.ring;
  if (!ring) return <Screen mode="night">{null}</Screen>;
  return (
    <Screen
      mode="night"
      center
      footer={
        <>
          <PrimaryButton label={t('alarmRinging.startMission')} onPress={() => router.push('/alarm/mission')} style={{ minHeight: 64 }} />
          {canSnooze(ring) ? <SecondaryButton label={t('alarmRinging.snooze', { count: rules.alarms.snoozeCount - ring.snoozes })} onPress={() => void snoozeAlarm()} /> : null}
        </>
      }
    >
      <View style={{ alignItems: 'center', gap: spacing.md }}>
        <StarPicture size={120} />
        <AppText style={{ fontSize: 68, lineHeight: 80, fontFamily: 'Nunito_800ExtraBold' }}>{clockText(app.now)}</AppText>
        <AppText variant="heading" style={{ textAlign: 'center' }}>{ring.label || t('alarmRinging.title')}</AppText>
        <AppText tone="muted">{t(ring.missionType === 'shake' ? 'alarmRinging.missionShake' : 'alarmRinging.missionMaths', { count: ring.missionType === 'shake' ? ring.level : ring.count })}</AppText>
      </View>
    </Screen>
  );
}
