/** The frame of every screen: background, safe areas, optional title bar, scrolling and a fixed footer. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import React from 'react';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../../text';
import { ThemeProvider, layout, minTouchSize, spacing, useTheme } from '../theme';
import type { ThemeMode } from '../theme';
import { AppText } from './AppText';

interface ScreenProps {
  children: ReactNode;
  title?: string;
  /** Shows a back arrow. */
  onBack?: () => void;
  back?: boolean;
  right?: ReactNode;
  footer?: ReactNode;
  /** Forces a theme; otherwise the screen follows the time of day (PRD 8.1). */
  mode?: ThemeMode;
  scroll?: boolean;
  /** Centres short content. */
  center?: boolean;
}

export function Screen({ mode, ...rest }: ScreenProps) {
  const theme = useTheme();
  const body = <ScreenBody {...rest} />;
  return mode && mode !== theme.mode ? <ThemeProvider mode={mode}>{body}</ThemeProvider> : body;
}

function ScreenBody({ children, title, onBack, back, right, footer, scroll = true, center }: Omit<ScreenProps, 'mode'>) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const goBack = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  const content = {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
    flexGrow: 1,
    justifyContent: center ? ('center' as const) : ('flex-start' as const),
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
      {title !== undefined || back || onBack || right ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: spacing.md, gap: spacing.xs }}>
          {back || onBack ? (
            <IconButton icon="chevron-back" label={t('common.back')} onPress={goBack} />
          ) : (
            <View style={{ width: spacing.sm }} />
          )}
          <AppText variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
            {title}
          </AppText>
          {right}
        </View>
      ) : null}
      {scroll ? (
        <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      ) : (
        <View style={[content, { flex: 1 }]}>{children}</View>
      )}
      {footer ? (
        <View style={{ paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: Math.max(insets.bottom, spacing.lg), gap: spacing.sm }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

export type IconName = keyof typeof Ionicons.glyphMap;

export function IconButton({ icon, label, onPress, tone = 'text' }: { icon: IconName; label: string; onPress: () => void; tone?: 'text' | 'accent' }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: minTouchSize, height: minTouchSize, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
    >
      <Ionicons name={icon} size={24} color={tone === 'accent' ? colors.accent : colors.text} />
    </Pressable>
  );
}
