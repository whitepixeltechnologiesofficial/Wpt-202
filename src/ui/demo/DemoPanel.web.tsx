/** Preview controls: jump through a night in seconds. Shown only on the web preview. */
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { previewPlatform, setPreviewPlatform } from '../../services/previewPlatform';
import { deleteEverything, finishOnboarding, saveFirstTimes, store } from '../../services';
import { fillSample, finishFocusNow, skip, skipToAlarm, skipToBedtime } from '../../services/demo';
import { t } from '../../text';
import { AppText, BottomSheet, Chip, SecondaryButton } from '../components';
import { clockText } from '../format';
import { useApp } from '../hooks/useApp';
import { spacing } from '../theme';

/** The preview changes its own address while it runs, so it starts again from where it was opened. */
function restart(): void {
  const start = (globalThis as { __previewUrl?: string }).__previewUrl;
  if (start) window.location.replace(start);
  else window.location.reload();
}

export function DemoPanel() {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const run = (job: () => Promise<unknown>) => () => {
    setOpen(false);
    void job();
  };
  const sample = async () => {
    if (!store.get()?.settings.onboarding_done) await saveFirstTimes('23:00', '07:00', true);
    await fillSample();
    await finishOnboarding();
  };
  const other = previewPlatform() === 'android' ? 'iphone' : 'android';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('demo.open')}
        testID="demo-open"
        onPress={() => setOpen(true)}
        style={{ position: 'absolute', right: 10, top: 10, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(30,36,48,0.72)', alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name="play-forward" size={20} color="#FFFFFF" />
      </Pressable>
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={t('demo.title')} closeLabel={t('demo.close')}>
        <AppText tone="muted">{t('demo.intro')}</AppText>
        <AppText variant="bodyStrong">{t('demo.now', { time: clockText(app.now) })}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label={t('demo.plusMinute')} selected={false} onPress={run(() => skip(1))} />
          <Chip label={t('demo.plusTen')} selected={false} onPress={run(() => skip(10))} />
          <Chip label={t('demo.plusHour')} selected={false} onPress={run(() => skip(60))} />
        </View>
        {app.settings.onboarding_done ? <SecondaryButton label={t('demo.toBedtime')} onPress={run(skipToBedtime)} /> : null}
        {app.home.nextAlarmAt !== null && app.settings.onboarding_done ? <SecondaryButton label={t('demo.toAlarm')} onPress={run(skipToAlarm)} /> : null}
        {app.focus ? <SecondaryButton label={t('demo.finishFocus')} onPress={run(finishFocusNow)} /> : null}
        {!app.focus && !app.night && !app.ring ? <SecondaryButton label={t('demo.sample')} onPress={run(sample)} /> : null}
        <SecondaryButton label={t(other === 'iphone' ? 'demo.showIphone' : 'demo.showAndroid')} onPress={() => { setPreviewPlatform(other); restart(); }} />
        <SecondaryButton label={t('demo.reset')} onPress={run(deleteEverything)} />
      </BottomSheet>
    </>
  );
}
