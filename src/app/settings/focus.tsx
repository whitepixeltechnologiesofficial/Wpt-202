// S-63 Focus settings
import React from 'react';

import { isOn, rules } from '../../../config/rules';
import { stepCustomDuration } from '../../domain/focus';
import { updateSettings } from '../../services';
import { t } from '../../text';
import { AppText, Card, Divider, Field, Screen, Stepper, Toggle } from '../../ui/components';
import { durationText } from '../../ui/format';
import { useApp } from '../../ui/hooks/useApp';
import { spacing } from '../../ui/theme';

export default function FocusSettingsScreen() {
  const { settings: s } = useApp();
  const { focusGoalMinMinutes: min, focusGoalMaxMinutes: max, focusGoalStepMinutes: step } = rules.other;
  return (
    <Screen back title={t('focusSettings.title')}>
      <Card style={{ gap: spacing.sm }}>
        <Field label={t('focusSettings.defaultLength')}>
          <Stepper value={t('common.minutes', { minutes: s.default_focus_min })} lessLabel={t('focus.stepperLess')} moreLabel={t('focus.stepperMore')}
            onLess={() => void updateSettings({ default_focus_min: stepCustomDuration(s.default_focus_min, 'down') })} onMore={() => void updateSettings({ default_focus_min: stepCustomDuration(s.default_focus_min, 'up') })}
            lessOff={s.default_focus_min <= rules.focus.customMinMinutes} moreOff={s.default_focus_min >= rules.focus.customMaxMinutes} />
        </Field>
        {isOn('SW-12') ? (
          <>
            <Divider />
            <Field label={t('focusSettings.dailyGoal')}>
              <Stepper value={s.focus_goal_min === 0 ? t('focusSettings.goalOff') : durationText(s.focus_goal_min)} lessLabel={t('nightSettings.less')} moreLabel={t('nightSettings.more')}
                onLess={() => void updateSettings({ focus_goal_min: s.focus_goal_min <= min ? 0 : s.focus_goal_min - step })} onMore={() => void updateSettings({ focus_goal_min: Math.max(min, s.focus_goal_min + step) })}
                lessOff={s.focus_goal_min === 0} moreOff={s.focus_goal_min >= max} />
            </Field>
          </>
        ) : null}
        <Divider />
        <Toggle label={t('focusSettings.sessionSound')} value={s.session_sound_on} onValueChange={(session_sound_on) => void updateSettings({ session_sound_on })} />
        <AppText variant="small" tone="muted">{t('focusSettings.soundHint')}</AppText>
      </Card>
    </Screen>
  );
}
