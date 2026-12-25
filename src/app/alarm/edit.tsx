// S-34 Alarm edit
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';

import { isOn, rules } from '../../../config/rules';
import { countLabelCharacters, limitLabel } from '../../domain/label';
import { changeAlarm, newAlarm, previewSound, snoozeMode } from '../../services';
import type { Alarm } from '../../services';
import { t } from '../../text';
import type { TextKey } from '../../text/t';
import { AppText, BottomSheet, Card, Chip, ClockPicker, DayChip, Field, LinkButton, PrimaryButton, Screen, SecondaryButton, Stepper, Toggle } from '../../ui/components';
import { repeatText, weekdayLong, weekdayShort } from '../../ui/format';
import { useApp } from '../../ui/hooks/useApp';
import { fontFamilies, minTouchSize, radius, spacing, useTheme } from '../../ui/theme';
import { showProblem } from '../(tabs)/alarms';

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const SOUNDS: [string, TextKey][] = [
  ['morning-bell', 'sounds.morningBell'], ['soft-chimes', 'sounds.softChimes'], ['birdsong', 'sounds.birdsong'],
  ['rising-tone', 'sounds.risingTone'], ['classic-beep', 'sounds.classicBeep'], ['strong-bell', 'sounds.strongBell'],
];
const LEVELS: TextKey[] = ['alarmEdit.levelEasy', 'alarmEdit.levelMedium', 'alarmEdit.levelHard'];

export default function AlarmEditScreen() {
  const app = useApp();
  const router = useRouter();
  const { colors, text } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = app.alarms.find((alarm) => alarm.id === id);
  const [draft, setDraft] = useState<Alarm>(() => existing ?? newAlarm(app.settings.default_wake_time));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const edit = (patch: Partial<Alarm>) => setDraft((before) => ({ ...before, ...patch }));
  const shake = draft.mission_type === 'shake';
  const snoozeAvailable = !(app.platform === 'iphone' && snoozeMode() === 'C');

  const finish = async (after: Alarm | null) => {
    if (busy) return;
    setBusy(true);
    setConfirmDelete(false);
    const result = await changeAlarm(draft.id, after);
    setBusy(false);
    if (result === 'saved') router.back();
    else if (result === 'mission_needed') router.replace('/alarm/mission');
    else showProblem(result);
  };

  return (
    <Screen
      title={t(existing ? 'alarmEdit.title' : 'alarmEdit.titleNew')}
      back
      footer={<PrimaryButton label={t(busy ? 'alarmEdit.saving' : 'alarmEdit.save')} disabled={busy} onPress={() => void finish({ ...draft, enabled: true, label: limitLabel(draft.label.trim()) })} />}
    >
      <Card><ClockPicker value={draft.time} onChange={(time) => edit({ time })} /></Card>

      <Card style={{ gap: spacing.md }}>
        <Field label={t('alarmEdit.repeat')} hint={draft.repeat_days.length === 0 ? t('alarmEdit.onceHint') : repeatText(draft.repeat_days)}>{null}</Field>
        <View style={{ flexDirection: 'row' }}>
          {DAYS.map((day) => {
            const on = draft.repeat_days.includes(day);
            return (
              <DayChip key={day} label={weekdayShort(day).slice(0, 2)} accessibilityLabel={t('alarmEdit.repeatDay', { day: weekdayLong(day) })} selected={on}
                onPress={() => edit({ repeat_days: on ? draft.repeat_days.filter((d) => d !== day) : [...draft.repeat_days, day].sort() })} />
            );
          })}
        </View>
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <AppText variant="bodyStrong">{t('alarmEdit.labelHint')}</AppText>
        <TextInput
          value={draft.label}
          onChangeText={(value) => edit({ label: limitLabel(value) })}
          accessibilityLabel={t('alarmEdit.label')}
          style={[text.body, { color: colors.text, fontFamily: fontFamilies.regular, minHeight: minTouchSize, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }]}
        />
        <AppText variant="small" tone="muted">{t('alarmEdit.labelCharacters', { count: countLabelCharacters(draft.label), maximum: rules.alarms.maximumLabelCharacters })}</AppText>
      </Card>

      <Card style={{ gap: spacing.md }}>
        <AppText variant="bodyStrong">{t('alarmEdit.mission')}</AppText>
        {isOn('SW-06') ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Chip grow label={t('alarmEdit.missionMaths')} selected={!shake} onPress={() => shake && edit({ mission_type: 'maths', level: rules.alarms.defaultMathsLevel, count: rules.alarms.defaultMathsProblems })} />
            <Chip grow label={t('alarmEdit.missionShake')} selected={shake} onPress={() => !shake && edit({ mission_type: 'shake', level: rules.alarms.shakeLevels[1], count: null })} />
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {LEVELS.map((key, index) => {
            const level = (shake ? rules.alarms.shakeLevels : rules.alarms.mathsDifficultyLevels)[index] ?? 1;
            return <Chip key={key} grow label={t(key)} selected={draft.level === level} onPress={() => edit({ level })} />;
          })}
        </View>
        {shake ? (
          <AppText tone="muted" style={{ textAlign: 'center' }}>{t('alarmEdit.shakes', { count: draft.level ?? 0 })}</AppText>
        ) : (
          <View style={{ alignItems: 'center' }}>
            <Stepper
              value={t('alarmEdit.problems', { count: draft.count ?? 1 })}
              lessLabel={t('alarmEdit.fewer')} moreLabel={t('alarmEdit.more')}
              onLess={() => edit({ count: (draft.count ?? 1) - 1 })} onMore={() => edit({ count: (draft.count ?? 1) + 1 })}
              lessOff={(draft.count ?? 1) <= rules.alarms.mathsMinimumProblems} moreOff={(draft.count ?? 1) >= rules.alarms.mathsMaximumProblems}
            />
          </View>
        )}
      </Card>

      <Card style={{ gap: spacing.md }}>
        <AppText variant="bodyStrong">{t('alarmEdit.sound')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {SOUNDS.map(([sound, key]) => (
            <Chip key={sound} label={t(key)} selected={draft.sound === sound} onPress={() => { edit({ sound }); void previewSound(sound); }} />
          ))}
        </View>
        <Toggle label={t('alarmEdit.vibration')} value={draft.vibration} onValueChange={(vibration) => edit({ vibration })} />
        {snoozeAvailable ? (
          <View>
            <Toggle label={t('alarmEdit.snooze')} value={draft.snooze_on} onValueChange={(snooze_on) => edit({ snooze_on })} />
            <AppText variant="small" tone="muted">{t('alarmEdit.snoozeLimit', { count: rules.alarms.snoozeCount, minutes: rules.alarms.snoozeDurationMinutes })}</AppText>
          </View>
        ) : null}
      </Card>

      {existing ? <LinkButton label={t('alarmEdit.delete')} tone="danger" onPress={() => setConfirmDelete(true)} /> : null}
      <BottomSheet visible={confirmDelete} onClose={() => setConfirmDelete(false)} title={t('alarmList.deleteTitle')} closeLabel={t('common.cancel')}>
        <PrimaryButton label={t('alarmEdit.delete')} onPress={() => void finish(null)} />
        <SecondaryButton label={t('common.cancel')} onPress={() => setConfirmDelete(false)} />
      </BottomSheet>
    </Screen>
  );
}
