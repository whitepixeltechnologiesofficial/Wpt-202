// S-33 Alarm list
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Platform, Pressable, View } from 'react-native';

import { rules } from '../../../config/rules';
import { changeAlarm, openVolume, permissionState, requestPermission, withNextSkipped } from '../../services';
import type { Alarm, PermissionState, SaveAlarmResult } from '../../services';
import { t } from '../../text';
import { AppText, Banner, Card, LinkButton, PrimaryButton, Screen } from '../../ui/components';
import { Switch } from '../../ui/components/Switch';
import { clockText, durationText, repeatText } from '../../ui/format';
import { useApp } from '../../ui/hooks/useApp';
import { NightBanner } from '../../ui/shell/NightBanner';
import { spacing, useTheme } from '../../ui/theme';

export function showProblem(result: SaveAlarmResult): void {
  const text =
    result === 'locked' ? t('alarmList.locked')
    : result === 'duplicate' ? t('alarmEdit.duplicateAlarmMessage')
    : result === 'limit' ? t('alarmEdit.limitMessage')
    : t('alarmEdit.saveFailed');
  if (Platform.OS === 'web') window.alert(text);
  else Alert.alert(text);
}

export default function AlarmsScreen() {
  const app = useApp();
  const router = useRouter();
  const [permission, setPermission] = useState<PermissionState | null>(null);

  const check = useCallback(() => void permissionState().then(setPermission), []);
  useEffect(() => {
    check();
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => subscription.remove();
  }, [check]);

  const change = async (alarm: Alarm, after: Alarm) => {
    const result = await changeAlarm(alarm.id, after);
    if (result === 'mission_needed') router.push('/alarm/mission');
    else if (result !== 'saved') showProblem(result);
  };

  return (
    <Screen
      title={t('alarmList.title')}
      footer={
        app.alarms.length < rules.alarms.maximumAlarms ? (
          <PrimaryButton label={t('alarmList.add')} onPress={() => router.push('/alarm/edit')} />
        ) : undefined
      }
    >
      <NightBanner />
      {permission && !permission.alarm.allowed ? (
        <Banner message={t('alarmList.permissionOff')} onFix={() => void requestPermission('alarmsIphone').then(check)} />
      ) : null}
      {permission?.alarm.allowed && !permission.alarm.exact ? (
        <Banner message={t('alarmList.bannerLate')} onFix={() => void requestPermission('exactAlarms')} />
      ) : null}
      {permission?.alarm.allowed && !permission.alarm.fullScreen ? (
        <Banner message={t('permissions.fullScreenAlarm.refused')} onFix={() => void requestPermission('fullScreenAlarm')} />
      ) : null}
      {permission?.lowVolume ? <Banner message={t('alarmList.lowVolume')} onFix={() => void openVolume()} /> : null}
      {app.alarms.length === 0 ? (
        <AppText tone="muted" style={{ textAlign: 'center', marginTop: spacing.xxxl }}>{t('alarmList.empty')}</AppText>
      ) : null}
      {app.alarms.map((alarm) => (
        <AlarmCard key={alarm.id} alarm={alarm} now={app.now} onChange={(after) => void change(alarm, after)} onOpen={() => router.push(`/alarm/edit?id=${alarm.id}` as never)} />
      ))}
    </Screen>
  );
}

function AlarmCard({ alarm, now, onChange, onOpen }: { alarm: Alarm; now: number; onChange: (after: Alarm) => void; onOpen: () => void }) {
  const { colors } = useTheme();
  const next = alarm.next_trigger_at ? Date.parse(alarm.next_trigger_at) : null;
  const time = clockText(alarm.time);
  return (
    <Card style={{ gap: spacing.xs, opacity: alarm.enabled ? 1 : 0.75 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('alarmList.editAlarm')}, ${time}`} onPress={onOpen} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}>
          <AppText variant="title" style={{ fontSize: 34, lineHeight: 42 }}>{time}</AppText>
          <AppText tone="muted">{[repeatText(alarm.repeat_days), alarm.label].filter(Boolean).join(' · ')}</AppText>
        </Pressable>
        <Switch label={`${t('alarmList.toggleAlarm')}, ${time}`} value={alarm.enabled} onChange={(enabled) => onChange({ ...alarm, enabled })} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name={alarm.mission_type === 'shake' ? 'phone-portrait-outline' : 'calculator-outline'} size={16} color={colors.mutedText} />
          <AppText variant="small" tone="muted">
            {alarm.skip_next && alarm.enabled ? t('alarmList.skipping') : next !== null ? t('alarmList.nextRing', { duration: durationText((next - now) / 60_000) }) : t('alarmList.off')}
          </AppText>
        </View>
        {alarm.enabled && alarm.repeat_days.length > 0 ? (
          <LinkButton label={t(alarm.skip_next ? 'alarmList.unskip' : 'alarmList.skip')} onPress={() => onChange(withNextSkipped(alarm, !alarm.skip_next))} />
        ) : null}
      </View>
    </Card>
  );
}
