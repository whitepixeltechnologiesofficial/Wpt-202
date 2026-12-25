// S-13 Focus result: a bloom or a bud, never a penalty.
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';

import { closeFocusResult, haptic } from '../../services';
import { t } from '../../text';
import { AppText, PrimaryButton, Screen, SecondaryButton } from '../../ui/components';
import { Reveal } from '../../ui/garden/Garden';
import { SceneCanvas } from '../../ui/garden/SceneCanvas';
import { budShapes, circle, flowerShapes } from '../../ui/garden/shapes';
import { generateFlower } from '../../domain/flowers';
import { useApp } from '../../ui/hooks/useApp';
import { useFrame } from '../../ui/hooks/useFrame';
import { dayColors, spacing } from '../../ui/theme';

export default function FocusResultScreen() {
  const app = useApp();
  const router = useRouter();
  const { width } = useFrame();
  const result = app.focusResult;
  const size = Math.min(width - 48, 320);

  const shapes = useMemo(() => {
    if (!result) return [];
    const back = { kind: 'path' as const, d: circle(size / 2, size / 2, size * 0.48), fill: dayColors.surface };
    const plant = result.bloom
      ? flowerShapes(generateFlower(result.seed, result.plannedMin), size / 2, size * 0.4, size * 0.24, size * 0.42)
      : budShapes(result.seed, size / 2, size * 0.42, size * 0.17, size * 0.38);
    return [back, ...plant];
  }, [result, size]);

  useEffect(() => {
    if (result?.bloom) void haptic('success');
  }, [result?.bloom]);

  if (!result) return <Screen mode="day">{null}</Screen>;
  return (
    <Screen
      mode="day"
      center
      footer={
        <>
          <PrimaryButton label={t('focus.resultGarden')} onPress={() => void closeFocusResult()} style={{ minHeight: 56 }} />
          <SecondaryButton label={t('focus.resultAgain')} onPress={() => void closeFocusResult().then(() => router.push('/focus/setup'))} />
        </>
      }
    >
      <View style={{ alignItems: 'center' }}>
        <Reveal>
          <SceneCanvas width={size} height={size} still={shapes} />
        </Reveal>
      </View>
      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading" accessibilityRole="header" style={{ textAlign: 'center' }}>{t(result.bloom ? 'focus.resultBloom' : 'focus.resultBud')}</AppText>
        {result.bloom ? <AppText tone="muted" style={{ textAlign: 'center' }}>{t('focus.minutesDone', { count: result.plannedMin })}</AppText> : null}
        {result.bloom && result.rare ? <AppText variant="bodyStrong" tone="accent" style={{ textAlign: 'center' }}>{t('focus.rare')}</AppText> : null}
      </View>
    </Screen>
  );
}
