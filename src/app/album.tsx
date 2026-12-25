// S-51 Seasons album: every past month, drawn from what was stored
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { getAlbum } from '../services';
import type { AlbumMonth } from '../services';
import { t } from '../text';
import { AppText, Screen } from '../ui/components';
import { monthText } from '../ui/format';
import { Garden } from '../ui/garden/Garden';
import { useFrame } from '../ui/hooks/useFrame';
import { layout, radius, spacing, useTheme } from '../ui/theme';

export default function AlbumScreen() {
  const [months, setMonths] = useState<AlbumMonth[] | null>(null);
  const { width } = useFrame();
  const { mode } = useTheme();
  const inner = width - 2 * layout.screenPadding;
  useEffect(() => void getAlbum().then(setMonths), []);
  return (
    <Screen back title={t('album.title')}>
      {months?.length === 0 ? <AppText tone="muted" style={{ textAlign: 'center', marginTop: spacing.xxxl }}>{t('album.empty')}</AppText> : null}
      {months?.map((month) => (
        <View key={month.month} style={{ gap: spacing.sm }}>
          <AppText variant="bodyStrong" accessibilityRole="header">{monthText(month.month)}</AppText>
          <View style={{ borderRadius: radius.card, overflow: 'hidden' }}>
            <Garden data={month} width={inner} height={inner * 0.95} night={mode === 'night'} label={monthText(month.month)} />
          </View>
          <AppText variant="small" tone="muted">{t('album.summary', { flowers: month.bloomCount, stars: month.starCount })}</AppText>
        </View>
      ))}
    </Screen>
  );
}
