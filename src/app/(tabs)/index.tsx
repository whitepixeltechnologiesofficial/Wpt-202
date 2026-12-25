// S-10 Home: the garden and sky, today at a glance, and the two main actions.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isOn } from '../../../config/rules';
import { setAppFlag, startNight } from '../../services';
import { t } from '../../text';
import { AppText, Card, LinkButton, PrimaryButton, SecondaryButton } from '../../ui/components';
import type { IconName } from '../../ui/components';
import { clockText, durationText } from '../../ui/format';
import { Garden, StarPicture } from '../../ui/garden/Garden';
import { useApp } from '../../ui/hooks/useApp';
import { useFrame } from '../../ui/hooks/useFrame';
import { layout, spacing, useTheme } from '../../ui/theme';

const TAB_BAR = 74;

export default function HomeScreen() {
  const app = useApp();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { width, height } = useFrame();
  const { home, settings } = app;
  const night = app.nightTime;
  const sceneHeight = Math.max(300, (height - TAB_BAR - insets.bottom) * 0.6);
  const goal = isOn('SW-12') ? settings.focus_goal_min : 0;
  const nightFirst = app.startChoice !== 'nap_only';

  const onNight = () => (app.startChoice === 'start' ? void startNight('night') : router.push('/night/outside'));
  const focusButton = { label: t('home.startFocus'), accessibilityHint: t('home.startFocusHint'), onPress: () => router.push('/focus/setup') };
  const nightButton = { label: t('home.startNight'), accessibilityHint: t('home.startNightHint'), onPress: onNight };
  const [main, other] = nightFirst ? [nightButton, focusButton] : [focusButton, nightButton];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: spacing.xl }}>
        <Garden
          data={home.scene}
          width={width}
          height={sceneHeight}
          night={night}
          topInset={insets.top}
          bottomInset={spacing.xl}
          label={t('home.sceneLabel', { flowers: home.scene.flowers.length, stars: home.scene.stars.length })}
        />
        {isOn('SW-08') ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('home.seasons')}
            onPress={() => router.push('/album')}
            style={({ pressed }) => ({ position: 'absolute', left: spacing.md, top: insets.top + spacing.sm, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(11,16,32,0.35)', opacity: pressed ? 0.6 : 1 })}
          >
            <Ionicons name="albums-outline" size={22} color="#FFFFFF" />
          </Pressable>
        ) : null}

        <View style={{ marginTop: -spacing.xl, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.background, paddingTop: spacing.xl, paddingHorizontal: layout.screenPadding, gap: spacing.lg }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Stat icon="flower-outline" label={t('home.focusToday')} value={goal > 0 ? t('home.goalProgress', { done: home.focusTodayMin, goal }) : t('common.minutes', { minutes: home.focusTodayMin })} progress={goal > 0 ? home.focusTodayMin / goal : undefined} />
            <Stat icon="alarm-outline" label={t('home.nextAlarm')} value={home.nextAlarmAt === null ? t('home.alarmOff') : clockText(home.nextAlarmAt)} />
            <Stat icon="star-outline" label={t('home.nightStreak')} value={t('home.streak', { count: home.nightStreak })} />
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <PrimaryButton {...main} style={{ flex: 1, minHeight: 56, paddingHorizontal: spacing.sm }} />
            <SecondaryButton {...other} style={{ flex: 1, minHeight: 56, paddingHorizontal: spacing.sm }} />
          </View>

          {home.lastNight ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${t('home.lastNight')}, ${t('home.lastNightSummary', { sleep: durationText(home.lastNight.sleepMin), score: home.lastNight.score })}`} accessibilityHint={t('home.lastNightTapHint')} onPress={() => router.push(`/report/${home.lastNight?.id}` as never)} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
                {home.lastNight.star === 'none' ? <Ionicons name="moon-outline" size={30} color={colors.mutedText} style={{ margin: 7 }} /> : <View style={{ backgroundColor: '#0B1020', borderRadius: 22 }}><StarPicture size={44} faint={home.lastNight.star === 'faint'} /></View>}
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">{t('home.lastNight')}</AppText>
                  <AppText variant="small" tone="muted">{t('home.lastNightSummary', { sleep: durationText(home.lastNight.sleepMin), score: home.lastNight.score })}</AppText>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.mutedText} />
              </Card>
            </Pressable>
          ) : (
            <AppText tone="muted" style={{ textAlign: 'center' }}>{t(home.showNoNight ? 'home.noNight' : 'home.firstNight')}</AppText>
          )}

          {home.showPhoneSetupCard ? (
            <SetupCard title={t('home.phoneSetupCard')} body={t('home.phoneSetupDescription')} onOpen={() => router.push('/settings/phone-setup')} onDismiss={() => void setAppFlag('phoneSetupDone')} />
          ) : null}
          {home.showBlockingCard ? (
            <SetupCard title={t('home.blockingCard')} body={t('home.blockingDescription')} onOpen={() => router.push('/settings/blocking')} onDismiss={() => void setAppFlag('hideBlockingCard')} />
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

function Stat({ icon, label, value, progress }: { icon: IconName; label: string; value: string; progress?: number }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <AppText variant="bodyStrong" style={{ textAlign: 'center' }}>{value}</AppText>
      <AppText variant="small" tone="muted" style={{ textAlign: 'center' }}>{label}</AppText>
      {progress !== undefined ? (
        <View style={{ width: '80%', height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 4 }}>
          <View style={{ width: `${Math.min(100, progress * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
        </View>
      ) : null}
    </View>
  );
}

function SetupCard({ title, body, onOpen, onDismiss }: { title: string; body: string; onOpen: () => void; onDismiss: () => void }) {
  return (
    <Card style={{ gap: spacing.xs }}>
      <AppText variant="bodyStrong">{title}</AppText>
      <AppText variant="small" tone="muted">{body}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginLeft: -spacing.md }}>
        <LinkButton label={t('home.blockingSetup')} onPress={onOpen} />
        {isOn('SW-19') ? <LinkButton label={t('home.dismiss')} tone="muted" onPress={onDismiss} /> : null}
      </View>
    </Card>
  );
}
