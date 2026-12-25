// S-20 Outside the night window (FR-NI-02)
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';

import { startNight } from '../../services';
import { t } from '../../text';
import { AppText, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { useApp } from '../../ui/hooks/useApp';
import { spacing } from '../../ui/theme';

export default function OutsideWindowScreen() {
  const app = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const late = app.startChoice === 'late';
  const start = (kind: 'night' | 'nap') => {
    if (busy) return;
    setBusy(true);
    void startNight(kind, kind === 'night' && late).then((ok) => !ok && setBusy(false));
  };
  return (
    <Screen
      center
      footer={
        <>
          {app.startChoice !== 'nap_only' ? <PrimaryButton label={t('night.startAnyway')} onPress={() => start('night')} disabled={busy} /> : null}
          {late ? (
            <SecondaryButton label={t('night.startNap')} onPress={() => start('nap')} disabled={busy} />
          ) : (
            <PrimaryButton label={t('night.startNap')} onPress={() => start('nap')} disabled={busy} />
          )}
          <SecondaryButton label={t('common.cancel')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </>
      }
    >
      <View style={{ gap: spacing.md }}>
        <AppText variant="title" accessibilityRole="header">{t('night.outsideBody')}</AppText>
        {late ? <AppText tone="muted">{t('night.lateBody')}</AppText> : null}
        <AppText tone="muted">{t('night.napBody')}</AppText>
      </View>
    </Screen>
  );
}
