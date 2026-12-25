/** S-16 and S-42: one plain question with "No" and "Yes". The answer cannot be changed. */
import React, { useState } from 'react';
import { View } from 'react-native';

import { t } from '../../text';
import type { ThemeMode } from '../theme';
import { spacing } from '../theme';
import { AppText, Screen, SecondaryButton } from '../components';

export function Question({ mode, title, body, note, onAnswer }: { mode: ThemeMode; title: string; body: string; note: string; onAnswer: (answer: 'yes' | 'no') => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const answer = (value: 'yes' | 'no') => {
    if (busy) return;
    setBusy(true);
    void onAnswer(value).finally(() => setBusy(false));
  };
  return (
    <Screen
      mode={mode}
      center
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <SecondaryButton label={t('common.no')} onPress={() => answer('no')} disabled={busy} style={{ flex: 1, minHeight: 56 }} />
          <SecondaryButton label={t('common.yes')} onPress={() => answer('yes')} disabled={busy} style={{ flex: 1, minHeight: 56 }} />
        </View>
      }
    >
      <AppText variant="bodyStrong" tone="accent">{title}</AppText>
      <AppText variant="heading" accessibilityRole="header">{body}</AppText>
      <AppText tone="muted">{note}</AppText>
    </Screen>
  );
}
