// S-40 Morning report, the nap report, and past reports from History.
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { isOn } from '../../../config/rules';
import { adAllowed, adWasShown, closeCelebration, closeReport, getReport, haptic, maybeAskForRating } from '../../services';
import type { ReportView } from '../../services';
import { t } from '../../text';
import { AppText, BottomSheet, Card, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { dayText, durationText } from '../../ui/format';
import { ConstellationPicture, Garden, Reveal, Ring, StarPicture } from '../../ui/garden/Garden';
import { AdSlot } from '../../ui/shell/AdSlot';
import { useApp } from '../../ui/hooks/useApp';
import { useFrame } from '../../ui/hooks/useFrame';
import { fontFamilies, layout, radius, spacing } from '../../ui/theme';

const BAND = { great: 'report.sentenceGreat', good: 'report.sentenceGood', okay: 'report.sentenceOkay', rough: 'report.sentenceRough' } as const;
const NAMES = { sprout: 'constellation.sprout', lantern: 'constellation.lantern', great: 'constellation.great' } as const;
const STARS_FOR = { sprout: 7, lantern: 30, great: 100 } as const;

function lowestSentence(report: ReportView): string {
  switch (report.lowest) {
    case 'duration':
      return t('report.lowestDuration', { slept: durationText(report.night.estSleepMin ?? 0), goal: durationText(report.sleepGoalMin) });
    case 'regularity':
      return t('report.lowestRegularity');
    case 'phoneFree':
      return t('report.lowestPhone', { count: report.scoringPickups });
    case 'wakeUp':
      return t('report.lowestWake');
    default:
      return t('report.allFull');
  }
}

export default function ReportScreen() {
  const app = useApp();
  const router = useRouter();
  const { id, history } = useLocalSearchParams<{ id: string; history?: string }>();
  const { width } = useFrame();
  const [report, setReport] = useState<ReportView | null>(null);
  const [showAd, setShowAd] = useState(false);
  const fresh = app.pendingReportId === id;
  const reload = app.home.lastNight?.score;

  useEffect(() => {
    let active = true;
    void getReport(id).then((view) => active && setReport(view));
    return () => {
      active = false;
    };
  }, [id, reload]);

  useEffect(() => {
    if (!history) void adAllowed(id).then(setShowAd);
  }, [id, history]);

  useEffect(() => {
    if (fresh && report?.night.star === 'star') void haptic('success');
  }, [fresh, report?.night.star]);

  const leave = async () => {
    if (fresh) {
      await maybeAskForRating(id);
      await closeReport();
    }
    if (history && router.canGoBack()) router.back();
    else router.dismissTo('/');
  };

  if (!report) return <Screen mode="night">{null}</Screen>;
  const { night } = report;
  const footer = <PrimaryButton label={t('report.done')} onPress={() => void leave()} style={{ minHeight: 56 }} />;

  if (night.kind === 'nap') {
    const minutes = (Date.parse(night.endAt ?? night.startAt) - Date.parse(night.startAt)) / 60_000;
    return (
      <Screen mode="night" center footer={footer}>
        <View style={{ alignItems: 'center', gap: spacing.md }}>
          <AppText variant="bodyStrong" tone="accent">{t('report.napTitle')}</AppText>
          <AppText variant="title" accessibilityRole="header">{t('report.napDuration', { duration: durationText(minutes) })}</AppText>
          <AppText tone="muted" style={{ textAlign: 'center' }}>{t('report.napSentence')}</AppText>
        </View>
      </Screen>
    );
  }

  const inner = width - 2 * layout.screenPadding;
  return (
    <Screen mode="night" footer={footer} title={t('report.title')} onBack={history ? () => void leave() : undefined}>
      <AppText tone="muted" style={{ textAlign: 'center' }}>{dayText(night.sleepDay ?? '', app.now)}</AppText>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        {night.star === 'none' || night.star === null ? null : (
          <Reveal><StarPicture size={120} faint={night.star === 'faint'} /></Reveal>
        )}
        <AppText style={{ textAlign: 'center' }}>{t(night.star === 'star' ? 'report.starFull' : night.star === 'faint' ? 'report.starFaint' : 'report.starNone')}</AppText>
      </View>
      <View accessible accessibilityLabel={`${t('report.scoreLabel')}: ${night.score}`} style={{ alignItems: 'center', gap: spacing.sm }}>
        <Ring size={168} progress={(night.score ?? 0) / 100}>
          <AppText style={{ fontSize: 58, lineHeight: 68, fontFamily: fontFamilies.extraBold }}>{night.score}</AppText>
        </Ring>
        <AppText tone="muted">{t('report.scoreLabel')}</AppText>
      </View>
      <AppText variant="bodyStrong" style={{ textAlign: 'center' }}>{`${t(BAND[report.band ?? 'okay'])} ${lowestSentence(report)}`}</AppText>
      <Card style={{ flexDirection: 'row', paddingHorizontal: spacing.xs }}>
        <Figure value={durationText(night.estSleepMin ?? 0)} label={t('report.estimatedSleep')} />
        <Figure value={String(report.scoringPickups)} label={t('report.pickups')} />
        <Figure value={t('home.streak', { count: report.nightStreak })} label={t('report.streak')} />
      </Card>
      {isOn('SW-16') ? <SecondaryButton label={t('report.details')} accessibilityHint={t('report.detailsHint')} onPress={() => router.push(`/report/details?id=${id}` as never)} /> : null}
      <View style={{ borderRadius: radius.card, overflow: 'hidden' }}>
        <Garden data={report.scene} width={inner} height={inner * 0.8} night label={t('report.garden')} />
      </View>
      {showAd ? <AdSlot onShown={() => void adWasShown()} /> : null}

      <BottomSheet visible={fresh && app.celebrate !== null} onClose={() => void closeCelebration()} title={t('celebration.title')} closeLabel={t('common.close')}>
        {app.celebrate ? (
          <View style={{ alignItems: 'center', gap: spacing.lg }}>
            <View style={{ backgroundColor: '#0B1020', borderRadius: radius.card }}><ConstellationPicture id={app.celebrate} size={220} /></View>
            <AppText style={{ textAlign: 'center' }}>{t('celebration.body', { count: STARS_FOR[app.celebrate], name: t(NAMES[app.celebrate]) })}</AppText>
          </View>
        ) : null}
        <PrimaryButton label={t('celebration.keepGoing')} onPress={() => void closeCelebration()} />
      </BottomSheet>
    </Screen>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: 2 }}>
      <AppText variant="bodyStrong" style={{ textAlign: 'center' }}>{value}</AppText>
      <AppText variant="small" tone="muted" style={{ textAlign: 'center' }}>{label}</AppText>
    </View>
  );
}
