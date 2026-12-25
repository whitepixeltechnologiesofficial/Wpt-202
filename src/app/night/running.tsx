// S-21 Night or nap in progress, with S-15 (pass) and S-22 ("I'm awake").
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clearNotice, imAwake, nightPass } from '../../services';
import { t } from '../../text';
import { AppText, BottomSheet, LinkButton, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { clockText, timerText } from '../../ui/format';
import { SceneCanvas } from '../../ui/garden/SceneCanvas';
import { buildScene } from '../../ui/garden/shapes';
import { useApp } from '../../ui/hooks/useApp';
import { useFrame } from '../../ui/hooks/useFrame';
import { ThemeProvider, layout, spacing, useTheme } from '../../ui/theme';

export default function NightRunningScreen() {
  return (
    <ThemeProvider mode="night">
      <Night />
    </ThemeProvider>
  );
}

function Night() {
  const app = useApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width, height } = useFrame();
  const [confirm, setConfirm] = useState(false);
  const { stars, constellations } = app.home.scene;
  const scene = React.useMemo(
    () => buildScene({ width, height, night: true, flowers: [], stars, constellations, topInset: insets.top + 190, moon: false }),
    [width, height, stars, constellations, insets.top],
  );
  const night = app.night;
  if (!night) return <Screen mode="night">{null}</Screen>;
  const nap = night.kind === 'nap';
  const alarmAt = app.home.nextAlarmAt;
  const message = app.notice === 'reminderDuringNap' ? t('night.reminderDuringNap') : night.earlyAlarmDone ? t('night.stillRunning') : app.platform === 'iphone' ? t('night.iphoneLockHint') : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ position: 'absolute', opacity: 0.45 }}>
        <SceneCanvas width={width} height={height} still={scene.still} twinkle={scene.twinkle} />
      </View>
      <View style={{ flex: 1, paddingTop: insets.top + spacing.xxl, paddingBottom: Math.max(insets.bottom, spacing.lg), paddingHorizontal: layout.screenPadding, justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', gap: spacing.xs }}>
          <AppText variant="bodyStrong" tone="muted">{t(nap ? 'night.napTitle' : 'night.runTitle')}</AppText>
          <AppText style={{ fontSize: 64, lineHeight: 76, fontFamily: 'Nunito_700Bold' }}>{clockText(app.now)}</AppText>
          <AppText tone="muted">{alarmAt === null ? t('night.noAlarmDue') : t('night.nextAlarm', { time: clockText(alarmAt) })}</AppText>
          <AppText variant="small" tone="muted">{t('night.since', { time: clockText(night.startAt) })}</AppText>
        </View>

        <View style={{ gap: spacing.md }}>
          {night.passEndsAt !== null ? (
            <View style={{ alignItems: 'center', gap: spacing.xs }}>
              <AppText variant="heading" tone="accent">{t('night.passTimeLeft', { time: timerText(night.passEndsAt - app.now) })}</AppText>
              <AppText tone="muted">{t('night.passActiveBody')}</AppText>
            </View>
          ) : null}
          {message ? (
            <AppText style={{ textAlign: 'center' }} onPress={app.notice ? () => void clearNotice() : undefined}>{message}</AppText>
          ) : null}
          {night.noAlarmSoon ? <LinkButton label={t('night.noAlarm')} onPress={() => router.push('/alarm/edit')} /> : null}
          <PrimaryButton label={t('night.awake')} onPress={() => setConfirm(true)} style={{ minHeight: 56 }} />
          {night.passEndsAt !== null ? (
            <SecondaryButton label={t('night.passBack')} onPress={() => void nightPass(false)} />
          ) : (
            <SecondaryButton label={t(night.passUsed ? 'night.passUsed' : 'night.nightPass')} disabled={night.passUsed} onPress={() => void nightPass(true)} />
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
            <LinkButton label={t('night.alarmsLink')} tone="muted" icon="alarm-outline" onPress={() => router.push('/alarms')} />
            <LinkButton label={t('night.settingsLink')} tone="muted" icon="settings-outline" onPress={() => router.push('/settings')} />
          </View>
        </View>
      </View>

      <BottomSheet visible={confirm} onClose={() => setConfirm(false)} title={t('night.awakeTitle')} closeLabel={t('common.close')}>
        <AppText>{t(nap ? 'night.napAwakeBody' : night.tooShortForStar ? 'night.awakeShortWarning' : 'night.awakeBody')}</AppText>
        <PrimaryButton label={t(nap ? 'night.napAwakeConfirm' : night.tooShortForStar ? 'night.awakeConfirmShort' : 'night.awakeConfirm')} onPress={() => { setConfirm(false); void imAwake(); }} />
        <SecondaryButton label={t('night.awakeCancel')} onPress={() => setConfirm(false)} />
      </BottomSheet>
    </View>
  );
}
