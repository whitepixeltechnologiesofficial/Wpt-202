// S-50 History: the last 7 days
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { isOn } from '../../../config/rules';
import { getHistory } from '../../services';
import type { HistoryNight, HistoryView } from '../../services';
import { t } from '../../text';
import type { TextKey } from '../../text/t';
import { AppText, Card, Screen } from '../../ui/components';
import { dayText, durationText } from '../../ui/format';
import { useApp } from '../../ui/hooks/useApp';
import { spacing, useTheme } from '../../ui/theme';

const STAR: Record<string, TextKey> = { star: 'history.star', faint: 'history.faintStar', none: 'history.noStar' };

export default function HistoryScreen() {
  const app = useApp();
  const [view, setView] = useState<HistoryView | null>(null);
  useFocusEffect(useCallback(() => void getHistory().then(setView), []));

  return (
    <Screen title={t('history.title')}>
      {view ? (
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Streak icon="star" title={t('history.nightStreak')} current={view.nightStreak.current} best={view.nightStreak.best} unit="home.streak" />
          {isOn('SW-11') ? <Streak icon="flower" title={t('history.focusStreak')} current={view.focusStreak.current} best={view.focusStreak.best} unit="history.days" /> : null}
        </View>
      ) : null}
      {view?.days.length === 0 ? <AppText tone="muted" style={{ textAlign: 'center', marginTop: spacing.xxxl }}>{t('history.empty')}</AppText> : null}
      {view?.days.map((day) => (
        <Card key={day.day} style={{ gap: spacing.sm }}>
          <AppText variant="bodyStrong" accessibilityRole="header">{dayText(day.day, app.now)}</AppText>
          {day.flowers + day.buds > 0 ? (
            <Row icon="flower-outline">
              <AppText>{[t('history.focusMinutes', { minutes: day.focusMin }), t('history.flowers', { count: day.flowers }), ...(day.buds > 0 ? [t('history.buds', { count: day.buds })] : [])].join(' · ')}</AppText>
            </Row>
          ) : null}
          {day.nights.map((night) => <NightLine key={night.id} night={night} />)}
        </Card>
      ))}
    </Screen>
  );
}

function NightLine({ night }: { night: HistoryNight }) {
  const router = useRouter();
  const { colors } = useTheme();
  const nap = night.kind === 'nap';
  return (
    <Pressable accessibilityRole="button" accessibilityHint={t('history.openReport')} onPress={() => router.push(`/report/${night.id}?history=1` as never)} style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Row icon={nap ? 'cafe-outline' : night.star === 'star' ? 'star' : night.star === 'faint' ? 'star-half-outline' : 'moon-outline'}>
        {nap ? (
          <AppText style={{ flex: 1 }}>{t('history.napRow', { duration: durationText(night.minutes) })}</AppText>
        ) : (
          <View style={{ flex: 1 }}>
            <AppText>{t('history.nightDuration', { duration: durationText(night.minutes) })}</AppText>
            <AppText variant="small" tone="muted">{`${t('history.scoreShort', { score: night.score ?? 0 })} · ${t(STAR[night.star ?? 'none'] ?? 'history.noStar')}`}</AppText>
          </View>
        )}
        <Ionicons name="chevron-forward" size={18} color={colors.mutedText} />
      </Row>
    </Pressable>
  );
}

function Row({ icon, children }: { icon: keyof typeof Ionicons.glyphMap; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      {children}
    </View>
  );
}

function Streak({ icon, title, current, best, unit }: { icon: 'star' | 'flower'; title: string; current: number; best: number; unit: 'home.streak' | 'history.days' }) {
  const { colors } = useTheme();
  return (
    <Card style={{ flex: 1, gap: 2 }}>
      <Ionicons name={icon} size={20} color={colors.accent} />
      <AppText variant="small" tone="muted">{title}</AppText>
      <AppText variant="heading">{t(unit, { count: current })}</AppText>
      <AppText variant="small" tone="muted">{`${t('history.best')}: ${best}`}</AppText>
    </Card>
  );
}
