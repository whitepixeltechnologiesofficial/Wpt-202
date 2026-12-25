// S-12 Focus in progress, with S-15 (pass) in the same place.
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { isOn } from '../../../config/rules';
import { getFocusStage } from '../../domain/focus';
import { clearNotice, focusPass, giveUpFocus } from '../../services';
import { t } from '../../text';
import { AppText, BottomSheet, Card, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { timerText } from '../../ui/format';
import { FocusFlower } from '../../ui/garden/Garden';
import { useApp } from '../../ui/hooks/useApp';
import { useFrame } from '../../ui/hooks/useFrame';
import { spacing } from '../../ui/theme';

const STAGE = { seed: 'focus.stageSeed', sprout: 'focus.stageSprout', bud: 'focus.stageBud', bloom: 'focus.stageBloom' } as const;

/** [iPhone, SW-01 off] The screen stays on, because locking would count as leaving (FR-FO-11b). */
function KeepAwake() {
  useEffect(() => {
    const on = activateKeepAwakeAsync('focus').catch(() => undefined);
    return () => void on.then(() => deactivateKeepAwake('focus')).catch(() => undefined);
  }, []);
  return null;
}

export default function FocusRunningScreen() {
  const app = useApp();
  const { width, height } = useFrame();
  const [confirm, setConfirm] = useState(false);
  const focus = app.focus;
  if (!focus) return <Screen mode="day">{null}</Screen>;
  const onPass = focus.status === 'pass';
  const stage = t(STAGE[getFocusStage(focus.progress)]);
  const size = Math.min(width - 48, height * 0.45, 380);

  return (
    <Screen
      mode="day"
      center
      footer={
        onPass ? (
          <PrimaryButton label={t('focus.passBack')} onPress={() => void focusPass(false)} style={{ minHeight: 56 }} />
        ) : (
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <SecondaryButton label={t(focus.passUsed ? 'focus.passUsed' : 'focus.takePass')} disabled={focus.passUsed} onPress={() => void focusPass(true)} style={{ flex: 1, paddingHorizontal: spacing.sm }} />
            <SecondaryButton label={t('focus.giveUp')} onPress={() => setConfirm(true)} style={{ flex: 1, paddingHorizontal: spacing.sm }} />
          </View>
        )
      }
    >
      {app.platform === 'iphone' && !isOn('SW-01') ? <KeepAwake /> : null}
      {app.notice === 'reminderDuringFocus' ? (
        <Card style={{ gap: spacing.sm }}>
          <AppText>{t('focus.reminderDuringFocus')}</AppText>
          <SecondaryButton label={t('common.close')} onPress={() => void clearNotice()} />
        </Card>
      ) : null}
      <View accessible accessibilityRole="image" accessibilityLabel={t('focus.progressLabel', { stage, percent: Math.floor(focus.progress * 100) })} style={{ alignItems: 'center' }}>
        <FocusFlower seed={focus.seed} plannedMin={focus.plannedMin} progress={Math.min(0.999, focus.progress)} size={size} />
      </View>
      <View style={{ alignItems: 'center', gap: spacing.xs }}>
        <AppText variant="bodyStrong" tone="accent">{onPass ? t('focus.passTitle') : stage}</AppText>
        <AppText variant="timer" style={{ fontSize: 56, lineHeight: 64 }}>
          {timerText(onPass && focus.passEndsAt !== null ? focus.passEndsAt - app.now : focus.remainingMs)}
        </AppText>
        <AppText tone="muted" style={{ textAlign: 'center' }}>{t(onPass ? 'focus.passBody' : 'focus.growing')}</AppText>
      </View>

      <BottomSheet visible={confirm} onClose={() => setConfirm(false)} title={t('focus.giveUpConfirm')} closeLabel={t('common.close')}>
        <PrimaryButton label={t('focus.giveUpNo')} onPress={() => setConfirm(false)} />
        <SecondaryButton label={t('focus.giveUpYes')} onPress={() => { setConfirm(false); void giveUpFocus(); }} />
      </BottomSheet>
    </Screen>
  );
}
