/** S-04: the settings each phone brand needs, so alarms ring on time (PRD 9.1.2). */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { openAppSettings, phoneBrand } from '../../services';
import { t } from '../../text';
import { en } from '../../text/en';
import { AppText, Card, Chip, SecondaryButton } from '../components';
import { fontFamilies, spacing, useTheme } from '../theme';

type Brand = keyof typeof en.brandGuide;
const BRANDS = Object.keys(en.brandGuide) as Brand[];
const SAME: Record<string, Brand> = { redmi: 'xiaomi', poco: 'xiaomi', honor: 'huawei' };

export function BrandGuide() {
  const { colors } = useTheme();
  const [brand, setBrand] = useState<Brand>('samsung');
  useEffect(() => {
    void phoneBrand().then(({ brand: own }) => {
      const key = own.trim().toLowerCase();
      const match = SAME[key] ?? BRANDS.find((b) => b === key);
      if (match) setBrand(match);
    });
  }, []);
  const guide: Record<string, string> = en.brandGuide[brand];
  const steps = ['step1', 'step2', 'step3', 'step4'].flatMap((key) => (guide[key] ? [guide[key]] : []));
  return (
    <View style={{ gap: spacing.lg }}>
      <AppText tone="muted">{t('onboarding.brandGuideIntro')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {BRANDS.map((b) => <Chip key={b} label={en.brandGuide[b].brands} selected={b === brand} onPress={() => setBrand(b)} />)}
      </View>
      <Card style={{ gap: spacing.md }}>
        {steps.map((step, index) => (
          <View key={step} style={{ flexDirection: 'row', gap: spacing.md }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <AppText variant="small" tone="onAccent" style={{ fontFamily: fontFamilies.bold }}>{index + 1}</AppText>
            </View>
            <AppText style={{ flex: 1 }}>{step}</AppText>
          </View>
        ))}
        <SecondaryButton label={t('onboarding.brandGuideOpenSettings')} onPress={() => void openAppSettings()} />
      </Card>
      <AppText variant="small" tone="muted">{t('onboarding.oemGuide.disclaimer')}</AppText>
    </View>
  );
}
