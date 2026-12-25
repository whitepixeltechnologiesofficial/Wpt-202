// S-41 Report details and corrections
import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { isOn } from '../../../config/rules';
import { correctTimes, getReport } from '../../services';
import type { EndReason, ReportView } from '../../services';
import { t } from '../../text';
import type { TextKey } from '../../text/t';
import { AppText, BottomSheet, Card, Divider, Field, PrimaryButton, Screen, SecondaryButton, TimeRow } from '../../ui/components';
import { clockText } from '../../ui/format';
import { spacing, useTheme } from '../../ui/theme';

const END: Record<EndReason, TextKey> = {
  alarm: 'reportDetails.endAlarm',
  alarm_stop_no_mission: 'reportDetails.endStopNoMission',
  awake: 'reportDetails.endAwake',
  auto: 'reportDetails.endAuto',
  wake_point: 'reportDetails.endWakePoint',
};

const hhmm = (at: number) => `${String(new Date(at).getHours()).padStart(2, '0')}:${String(new Date(at).getMinutes()).padStart(2, '0')}`;

/** The moment with this clock time that lies closest to the old value. */
function near(at: number, time: string): number {
  const date = new Date(at);
  date.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)), 0, 0);
  const day = 86_400_000;
  return [date.getTime() - day, date.getTime(), date.getTime() + day].reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
}

export default function ReportDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<ReportView | null>(null);
  const [editing, setEditing] = useState<{ onset: number; wake: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => getReport(id).then(setReport), [id]);
  useEffect(() => void load(), [load]);

  if (!report?.night.parts) return <Screen mode="night" back>{null}</Screen>;
  const { night, partMax } = report;
  const parts = report.night.parts;
  const onset = Date.parse(night.onsetAt ?? night.startAt);
  const pickups = report.use.filter((u) => u.pickup);
  const span = (from: number | string, to: number | string) => t('reportDetails.during', { from: clockText(new Date(from).getTime()), to: clockText(new Date(to).getTime()) });

  const save = async () => {
    if (!editing) return;
    if (!(await correctTimes(id, editing.onset, editing.wake))) return setFailed(true);
    setEditing(null);
    await load();
  };

  return (
    <Screen mode="night" back title={t('reportDetails.title')}>
      <Card style={{ gap: spacing.md }}>
        <AppText variant="bodyStrong">{t('reportDetails.scoreParts')}</AppText>
        <Part label={t('reportDetails.duration')} points={parts.duration} max={partMax.duration} />
        <Part label={t('reportDetails.regularity')} points={parts.regularity} max={partMax.regularity} />
        <Part label={t('reportDetails.phoneFree')} points={parts.phoneFree} max={partMax.phoneFree} />
        {parts.noAlarmInvolved ? (
          <AppText variant="small" tone="muted">{t('reportDetails.noAlarmScaled')}</AppText>
        ) : (
          <Part label={t('reportDetails.wakeUp')} points={parts.wakeUp} max={partMax.wakeUp} />
        )}
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Line label={t('reportDetails.started')} value={clockText(Date.parse(night.startAt))} />
        <Line label={t('reportDetails.onset')} value={clockText(onset)} />
        <Line label={t('reportDetails.wakeTime')} value={clockText(report.wakeAt)} />
        <Line label={t('reportDetails.endReasonLabel')} value={t(END[night.endReason ?? 'auto'])} />
        <Divider />
        <Line label={t('reportDetails.pickupTimes')} value={pickups.length === 0 ? t('reportDetails.none') : pickups.map((u) => span(u.start, u.end)).join('\n')} />
        <Line label={t('reportDetails.unknownPeriods')} value={night.unknown.length === 0 ? t('reportDetails.none') : night.unknown.map((u) => span(u.from, u.to)).join('\n')} />
        {night.manualEdit ? <AppText variant="small" tone="muted">{t('reportDetails.corrected')}</AppText> : null}
      </Card>
      {isOn('SW-15') ? <SecondaryButton label={t('reportDetails.edit')} onPress={() => { setFailed(false); setEditing({ onset, wake: report.wakeAt }); }} /> : null}
      <BottomSheet visible={editing !== null} onClose={() => setEditing(null)} title={t('reportDetails.edit')} closeLabel={t('common.cancel')}>
        <AppText tone="muted">{t('reportDetails.correctIntro')}</AppText>
        {editing ? (
          <>
            <TimeRow label={t('reportDetails.onset')} value={hhmm(editing.onset)} onChange={(v) => setEditing({ ...editing, onset: near(onset, v) })} />
            <TimeRow label={t('reportDetails.wakeTime')} value={hhmm(editing.wake)} onChange={(v) => setEditing({ ...editing, wake: near(report.wakeAt, v) })} />
          </>
        ) : null}
        {failed ? <AppText tone="danger">{t('reportDetails.correctFailed')}</AppText> : null}
        <PrimaryButton label={t('reportDetails.save')} onPress={() => void save()} />
      </BottomSheet>
    </Screen>
  );
}

function Part({ label, points, max }: { label: string; points: number; max: number }) {
  const { colors } = useTheme();
  const value = t('reportDetails.points', { points, max });
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText>{label}</AppText>
        <AppText tone="muted">{value}</AppText>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border }}>
        <View style={{ height: 8, borderRadius: 4, width: `${(points / max) * 100}%`, backgroundColor: colors.accent }} />
      </View>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <Field label={label}>
      <AppText variant="bodyStrong" style={{ textAlign: 'right' }}>{value}</AppText>
    </Field>
  );
}
