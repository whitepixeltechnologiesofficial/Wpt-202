// S-62 Night and sleep. Bedtime and the night window always move together (FR-SE-01).
import React from 'react';
import { View } from 'react-native';

import { isOn, rules } from '../../../config/rules';
import { minutesToTime, timeToMinutes, updateSettings } from '../../services';
import { t } from '../../text';
import { AppText, Card, Chip, Divider, Field, Screen, Stepper, TimeRow, Toggle } from '../../ui/components';
import { clockText, durationText } from '../../ui/format';
import { useApp } from '../../ui/hooks/useApp';
import { spacing } from '../../ui/theme';

export default function NightSettingsScreen() {
  const app = useApp();
  const s = app.settings;
  const bedtime = timeToMinutes(s.bedtime);
  const before = rules.night.windowBeforeBedtimeHours * 60;
  const after = rules.night.windowAfterBedtimeHours * 60;
  const { score } = rules;
  return (
    <Screen back title={t('nightSettings.title')}>
      {app.night ? <AppText tone="muted">{t('nightSettings.nextSession')}</AppText> : null}
      <Card style={{ gap: spacing.sm }}>
        <TimeRow label={t('nightSettings.bedtime')} value={s.bedtime} onChange={(value) => void updateSettings({ bedtime: value })} />
        <Divider />
        <TimeRow label={t('nightSettings.windowStart')} value={minutesToTime(bedtime - before)} onChange={(value) => void updateSettings({ bedtime: minutesToTime(timeToMinutes(value) + before) })} />
        <AppText variant="small" tone="muted">{t('nightSettings.windowNote', { from: clockText(minutesToTime(bedtime - before)), to: clockText(minutesToTime(bedtime + after)) })}</AppText>
        <AppText variant="small" tone="muted">{t('nightSettings.bedtimeNote')}</AppText>
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <Field label={t('nightSettings.sleepGoal')}>
          <Stepper value={durationText(s.sleep_goal_min)} lessLabel={t('nightSettings.less')} moreLabel={t('nightSettings.more')}
            onLess={() => void updateSettings({ sleep_goal_min: s.sleep_goal_min - score.sleepGoalStepMinutes })} onMore={() => void updateSettings({ sleep_goal_min: s.sleep_goal_min + score.sleepGoalStepMinutes })}
            lessOff={s.sleep_goal_min <= score.sleepGoalMinHours * 60} moreOff={s.sleep_goal_min >= score.sleepGoalMaxHours * 60} />
        </Field>
        <Divider />
        <Field label={t('nightSettings.allowance')}>
          <Stepper value={durationText(s.allowance_min)} lessLabel={t('nightSettings.less')} moreLabel={t('nightSettings.more')}
            onLess={() => void updateSettings({ allowance_min: s.allowance_min - score.fallingAsleepAllowanceStepMinutes })} onMore={() => void updateSettings({ allowance_min: s.allowance_min + score.fallingAsleepAllowanceStepMinutes })}
            lessOff={s.allowance_min <= score.fallingAsleepAllowanceMinMinutes} moreOff={s.allowance_min >= score.fallingAsleepAllowanceMaxMinutes} />
        </Field>
      </Card>
      {isOn('SW-14') ? (
        <Card style={{ gap: spacing.sm }}>
          <Toggle label={t('nightSettings.reminder')} value={s.reminder_on} onValueChange={(reminder_on) => void updateSettings({ reminder_on })} />
          {s.reminder_on ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {rules.other.bedtimeReminderOffsetsMinutes.map((minutes) => (
                <Chip key={minutes} label={minutes === 0 ? t('nightSettings.offsetZero') : t('nightSettings.offsetValue', { minutes })} selected={s.reminder_offset_min === minutes} onPress={() => void updateSettings({ reminder_offset_min: minutes })} />
              ))}
            </View>
          ) : null}
        </Card>
      ) : null}
    </Screen>
  );
}
