// S-64 Privacy and data, with the policy, the terms and "Delete all data" (FR-PR-04)
import React, { useState } from 'react';
import { View } from 'react-native';

import { deleteEverything, updateSettings } from '../../services';
import { t } from '../../text';
import type { TextKey } from '../../text/t';
import { AppText, BottomSheet, Card, Divider, LinkButton, NavRow, PrimaryButton, Screen, SecondaryButton, Toggle } from '../../ui/components';
import { useApp } from '../../ui/hooks/useApp';
import { spacing } from '../../ui/theme';

export default function PrivacyScreen() {
  const app = useApp();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [document, setDocument] = useState<'policy' | 'terms' | null>(null);
  const [busy, setBusy] = useState(false);
  const parts = document === 'terms' ? [1, 2, 3, 4] : [1, 2, 3, 4, 5];

  return (
    <Screen back title={t('privacy.title')}>
      <Card style={{ gap: spacing.xs }}>
        <Toggle label={t('privacy.crashReports')} value={app.settings.crash_reports_on} onValueChange={(crash_reports_on) => void updateSettings({ crash_reports_on })} />
        <AppText variant="small" tone="muted">{t('privacy.crashSoon')}</AppText>
        <AppText variant="small" tone="muted">{t('privacy.adsSoon')}</AppText>
      </Card>
      <Card style={{ paddingVertical: 4 }}>
        <NavRow icon="document-text-outline" label={t('privacy.policy')} onPress={() => setDocument('policy')} />
        <Divider />
        <NavRow icon="reader-outline" label={t('privacy.terms')} onPress={() => setDocument('terms')} />
      </Card>
      <LinkButton label={t('privacy.deleteAll')} tone="danger" icon="trash-outline" onPress={() => setStep(1)} />

      <BottomSheet visible={document !== null} onClose={() => setDocument(null)} title={t(document === 'terms' ? 'privacy.termsTitle' : 'privacy.policyTitle')} closeLabel={t('common.close')}>
        {parts.map((n) => (
          <View key={n} style={{ gap: spacing.xs }}>
            <AppText variant="bodyStrong" accessibilityRole="header">{t(`privacy.${document ?? 'policy'}${n}Title` as TextKey)}</AppText>
            <AppText>{t(`privacy.${document ?? 'policy'}${n}` as TextKey)}</AppText>
          </View>
        ))}
        <AppText tone="muted">{t('about.email')}</AppText>
        <SecondaryButton label={t('common.close')} onPress={() => setDocument(null)} />
      </BottomSheet>

      <BottomSheet visible={step > 0} onClose={() => setStep(0)} title={t('privacy.deletePrompt')} closeLabel={t('common.cancel')}>
        <AppText>{t('privacy.deleteWarning')}</AppText>
        <PrimaryButton label={t('privacy.deleteCancel')} onPress={() => setStep(0)} />
        {step === 1 ? (
          <SecondaryButton label={t('privacy.deleteConfirm')} onPress={() => setStep(2)} />
        ) : (
          <LinkButton label={t('privacy.deleteFinal')} tone="danger" onPress={() => { if (busy) return; setBusy(true); setStep(0); void deleteEverything(); }} />
        )}
      </BottomSheet>
    </Screen>
  );
}
