// S-65 Help and FAQ
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { copyEmail, sendFeedback } from '../../services';
import { t } from '../../text';
import type { TextKey } from '../../text/t';
import { AppText, Card, Divider, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { spacing, useTheme } from '../../ui/theme';

const QUESTIONS = Array.from({ length: 10 }, (_, i) => i + 1);

export default function HelpScreen() {
  const { colors } = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const [noEmail, setNoEmail] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <Screen back title={t('help.title')}>
      <Card style={{ paddingVertical: 4 }}>
        {QUESTIONS.map((n) => (
          <View key={n}>
            {n > 1 ? <Divider /> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={t(`help.faq${n}` as TextKey)} accessibilityState={{ expanded: open === n }} onPress={() => setOpen(open === n ? null : n)} style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm }}>
              <AppText variant="bodyStrong" style={{ flex: 1 }}>{t(`help.faq${n}` as TextKey)}</AppText>
              <Ionicons name={open === n ? 'chevron-up' : 'chevron-down'} size={18} color={colors.mutedText} />
            </Pressable>
            {open === n ? <AppText style={{ paddingBottom: spacing.lg }}>{t(`help.faq${n}Answer` as TextKey)}</AppText> : null}
          </View>
        ))}
      </Card>
      <PrimaryButton label={t('help.sendFeedback')} accessibilityHint={t('help.feedbackHint')} onPress={() => void sendFeedback().then((ok) => setNoEmail(!ok))} />
      <AppText variant="small" tone="muted" style={{ textAlign: 'center' }}>{t('help.feedbackHint')}</AppText>
      {noEmail ? (
        <Card style={{ gap: spacing.sm }}>
          <AppText>{t('help.noEmailApp')}</AppText>
          <AppText variant="bodyStrong" selectable>{t('about.email')}</AppText>
          <SecondaryButton label={t(copied ? 'help.copied' : 'help.copy')} onPress={() => void copyEmail().then(() => setCopied(true))} />
        </Card>
      ) : null}
    </Screen>
  );
}
