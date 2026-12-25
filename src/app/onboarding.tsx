// S-01 Welcome, S-02 How it works, S-03 Set your times, then S-05 permissions and S-04 phone setup.
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isOn } from '../../config/rules';
import { finishOnboarding, permissionsNeeded, phoneBrand, saveFirstTimes, setAppFlag } from '../services';
import type { PermissionKind, SceneData } from '../services';
import { t } from '../text';
import type { TextKey } from '../text/t';
import { AppText, Card, Divider, PrimaryButton, Screen, SecondaryButton, TimeRow, Toggle } from '../ui/components';
import type { IconName } from '../ui/components';
import { Garden } from '../ui/garden/Garden';
import { useApp } from '../ui/hooks/useApp';
import { useFrame } from '../ui/hooks/useFrame';
import { BrandGuide } from '../ui/shell/BrandGuide';
import { PermissionSheet } from '../ui/shell/PermissionSheet';
import { ThemeProvider, layout, spacing, useTheme } from '../ui/theme';

/** A small sample garden for the first screen; it is only a picture and is never saved. */
const SAMPLE: SceneData = {
  flowers: [5000, 5074, 6217, 5148, 5222, 5296, 7001, 5370, 9120, 5444, 8123].map((seed, i) => ({ seed, plannedMin: [45, 60, 25][i % 3] ?? 25, bud: i === 3 })),
  stars: [913, 926, 939, 952, 965, 978, 991, 1004, 1017].map((seed) => ({ seed, faint: false })),
  constellations: ['sprout'],
};
const POINTS: [IconName, TextKey][] = [
  ['flower-outline', 'onboarding.howPoint1'],
  ['star-outline', 'onboarding.howPoint2'],
  ['alarm-outline', 'onboarding.howPoint3'],
];

export default function OnboardingScreen() {
  const app = useApp();
  const [step, setStep] = useState<'welcome' | 'how' | 'times' | 'brand'>('welcome');
  const [bedtime, setBedtime] = useState(app.settings.bedtime);
  const [wake, setWake] = useState(app.settings.default_wake_time);
  const [reminder, setReminder] = useState(app.settings.reminder_on);
  const [queue, setQueue] = useState<PermissionKind[]>([]);
  const [busy, setBusy] = useState(false);

  const afterPermissions = async () => {
    const { needsGuide } = await phoneBrand();
    if (needsGuide) setStep('brand');
    else await finishOnboarding();
  };
  const save = async () => {
    if (busy) return;
    setBusy(true);
    await saveFirstTimes(bedtime, wake, reminder);
    const needed = await permissionsNeeded();
    if (needed.length > 0) setQueue(needed);
    else await afterPermissions();
    setBusy(false);
  };
  const nextPermission = () => {
    const rest = queue.slice(1);
    setQueue(rest);
    if (rest.length === 0) void afterPermissions();
  };

  if (step === 'welcome') return <Welcome onNext={() => setStep('how')} />;
  if (step === 'how') return <HowItWorks onNext={() => setStep('times')} />;
  if (step === 'brand') {
    return (
      <Screen
        mode="day"
        title={t('onboarding.brandGuideTitle')}
        footer={
          <>
            <PrimaryButton label={t('onboarding.brandGuideDone')} onPress={() => void setAppFlag('phoneSetupDone').then(finishOnboarding)} />
            {isOn('SW-19') ? <SecondaryButton label={t('onboarding.brandGuideLater')} onPress={() => void finishOnboarding()} /> : null}
          </>
        }
      >
        <BrandGuide />
      </Screen>
    );
  }
  return (
    <Screen mode="day" center footer={<PrimaryButton label={t('onboarding.timesSave')} onPress={() => void save()} disabled={busy} style={{ minHeight: 56 }} />}>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="title" accessibilityRole="header">{t('onboarding.timesTitle')}</AppText>
        <AppText tone="muted">{t('onboarding.timesSubtitle')}</AppText>
      </View>
      <Card style={{ gap: spacing.sm }}>
        <TimeRow label={t('onboarding.bedtimeLabel')} value={bedtime} onChange={setBedtime} />
        <Divider />
        <TimeRow label={t('onboarding.wakeTimeLabel')} value={wake} onChange={setWake} />
        {isOn('SW-14') ? (
          <>
            <Divider />
            <Toggle label={t('onboarding.bedtimeReminder')} value={reminder} onValueChange={setReminder} />
          </>
        ) : null}
      </Card>
      <PermissionSheet kind={queue[0] ?? null} onClose={nextPermission} />
    </Screen>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  return (
    <ThemeProvider mode="day">
      <WelcomeBody onNext={onNext} />
    </ThemeProvider>
  );
}

function WelcomeBody({ onNext }: { onNext: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useFrame();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Garden data={SAMPLE} width={width} height={height * 0.6} night={false} topInset={insets.top} bottomInset={28} />
      <View style={{ flex: 1, marginTop: -28, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.background, padding: layout.screenPadding, paddingTop: spacing.xxl, paddingBottom: Math.max(insets.bottom, spacing.lg), justifyContent: 'space-between' }}>
        <View style={{ gap: spacing.md }}>
          <AppText variant="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{t('onboarding.welcomeTitle')}</AppText>
          <AppText tone="muted" style={{ textAlign: 'center' }}>{t('onboarding.welcomeMessage')}</AppText>
        </View>
        <PrimaryButton label={t('onboarding.getStarted')} accessibilityHint={t('onboarding.welcomeButtonHint')} onPress={onNext} style={{ minHeight: 56 }} />
      </View>
    </View>
  );
}

function HowItWorks({ onNext }: { onNext: () => void }) {
  return (
    <Screen mode="day" center footer={<PrimaryButton label={t('onboarding.howNext')} onPress={onNext} style={{ minHeight: 56 }} />}>
      <AppText variant="title" accessibilityRole="header">{t('onboarding.howTitle')}</AppText>
      {POINTS.map(([icon, key]) => <Point key={key} icon={icon} text={t(key)} />)}
    </Screen>
  );
}

function Point({ icon, text }: { icon: IconName; text: string }) {
  const { colors } = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={28} color={colors.accent} />
      </View>
      <AppText variant="bodyStrong" style={{ flex: 1 }}>{text}</AppText>
    </Card>
  );
}
