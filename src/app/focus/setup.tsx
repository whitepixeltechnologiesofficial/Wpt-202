// S-11 Focus setup
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { isOn, rules } from '../../../config/rules';
import { stepCustomDuration } from '../../domain/focus';
import { getBlockingData, startFocus } from '../../services';
import { t } from '../../text';
import { AppText, Card, Chip, LinkButton, PrimaryButton, Screen, Stepper } from '../../ui/components';
import { useApp } from '../../ui/hooks/useApp';
import { spacing } from '../../ui/theme';

const LABELS = ['Study', 'Work', 'Reading', 'Other'] as const;
const PRESETS: readonly number[] = rules.focus.presetsMinutes;

export default function FocusSetupScreen() {
  const app = useApp();
  const router = useRouter();
  const [minutes, setMinutes] = useState(app.settings.default_focus_min);
  const [custom, setCustom] = useState(!PRESETS.includes(app.settings.default_focus_min));
  const [blocked, setBlocked] = useState<number | null>(null);
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const android = app.platform === 'android' && isOn('SW-05');

  useEffect(() => {
    if (android) void getBlockingData().then((data) => setBlocked(data.lists.focus.length));
  }, [android]);

  const start = () => {
    if (busy) return;
    setBusy(true);
    void startFocus(minutes, label).then((ok) => !ok && setBusy(false));
  };

  return (
    <Screen mode="day" back title={t('focus.setupTitle')} footer={<PrimaryButton label={t('focus.start')} onPress={start} disabled={busy} style={{ minHeight: 56 }} />}>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="title" accessibilityRole="header">{t('focus.howLong')}</AppText>
        <AppText tone="muted">{t('focus.setupSubtitle')}</AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {PRESETS.map((preset) => (
          <Chip grow key={preset} label={t('common.minutes', { minutes: preset })} selected={!custom && minutes === preset} onPress={() => { setCustom(false); setMinutes(preset); }} />
        ))}
        <Chip grow label={t('focus.custom')} selected={custom} onPress={() => setCustom(true)} />
      </View>
      {custom ? (
        <Card style={{ alignItems: 'center' }}>
          <Stepper
            value={t('common.minutes', { minutes })}
            lessLabel={t('focus.stepperLess')}
            moreLabel={t('focus.stepperMore')}
            onLess={() => setMinutes(stepCustomDuration(minutes, 'down'))}
            onMore={() => setMinutes(stepCustomDuration(minutes, 'up'))}
            lessOff={minutes <= rules.focus.customMinMinutes}
            moreOff={minutes >= rules.focus.customMaxMinutes}
          />
        </Card>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <AppText tone="muted">{t('focus.labelTitle')}</AppText>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {LABELS.map((name) => (
            <Chip grow key={name} label={t(`focus.label${name}`)} selected={label === name} onPress={() => setLabel(label === name ? null : name)} />
          ))}
        </View>
      </View>
      {android && blocked !== null ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.xs }}>
          <AppText>{t('focus.blockingCount', { count: blocked })}</AppText>
          <LinkButton label={t('focus.blockingEdit')} onPress={() => router.push('/settings/blocking')} />
        </Card>
      ) : null}
      {app.platform === 'iphone' && !isOn('SW-01') ? (
        <Card><AppText>{t('focus.iphoneLockWarning')}</AppText></Card>
      ) : null}
    </Screen>
  );
}
