/** Small controls shared by several screens: chips, steppers, list rows, time rows and text links. */
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { t } from '../../text';
import { fontFamilies, minTouchSize, radius, spacing, useTheme } from '../theme';
import { clockText } from '../format';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { PrimaryButton } from './PrimaryButton';
import type { IconName } from './Screen';

export function Chip({ label, selected, onPress, accessibilityLabel, grow }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string; grow?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: minTouchSize,
        minWidth: minTouchSize,
        flexGrow: grow ? 1 : 0,
        flexBasis: grow ? 0 : 'auto',
        paddingHorizontal: grow ? spacing.xs : spacing.lg,
        borderRadius: radius.chip,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.accent : colors.border,
        backgroundColor: selected ? colors.accent : colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <AppText variant="bodyStrong" tone={selected ? 'onAccent' : 'default'} style={{ textAlign: 'center' }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** One day of the week. Seven of these fit in a row on small phones; the whole column can be tapped. */
export function DayChip({ label, selected, onPress, accessibilityLabel }: { label: string; selected: boolean; onPress: () => void; accessibilityLabel: string }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={accessibilityLabel} onPress={onPress} hitSlop={4} style={({ pressed }) => ({ flex: 1, height: minTouchSize, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.accent : colors.surface, borderWidth: selected ? 0 : 1, borderColor: colors.controlOff }}>
        <AppText variant="small" tone={selected ? 'onAccent' : 'default'} maxFontSizeMultiplier={1.3} style={{ fontFamily: fontFamilies.bold }}>{label}</AppText>
      </View>
    </Pressable>
  );
}

export function Stepper({ value, onLess, onMore, lessLabel, moreLabel, lessOff, moreOff }: { value: string; onLess: () => void; onMore: () => void; lessLabel: string; moreLabel: string; lessOff?: boolean; moreOff?: boolean }) {
  const { colors } = useTheme();
  const button = (icon: IconName, label: string, onPress: () => void, off?: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({ width: minTouchSize, height: minTouchSize, borderRadius: minTouchSize / 2, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.35 : pressed ? 0.6 : 1 })}
    >
      <Ionicons name={icon} size={22} color={colors.accent} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      {button('remove', lessLabel, onLess, lessOff)}
      <AppText variant="bodyStrong" accessibilityLiveRegion="polite" style={{ minWidth: 72, textAlign: 'center' }}>
        {value}
      </AppText>
      {button('add', moreLabel, onMore, moreOff)}
    </View>
  );
}

/** A label with a control on the right; it wraps when the text is large (AX-01). */
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: minTouchSize }}>
      <View style={{ flexShrink: 1, flexGrow: 1, flexBasis: 100 }}>
        <AppText>{label}</AppText>
        {hint ? <AppText variant="small" tone="muted">{hint}</AppText> : null}
      </View>
      {children}
    </View>
  );
}

export function NavRow({ icon, label, hint, onPress, value }: { icon?: IconName; label: string; hint?: string; value?: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, opacity: pressed ? 0.6 : 1 })}
    >
      {icon ? (
        <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
          <Ionicons name={icon} size={21} color={colors.accent} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{label}</AppText>
        {hint ? <AppText variant="small" tone="muted">{hint}</AppText> : null}
      </View>
      {value ? <AppText tone="muted">{value}</AppText> : null}
      <Ionicons name="chevron-forward" size={18} color={colors.mutedText} />
    </Pressable>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: 1, backgroundColor: colors.border }} />;
}

export function LinkButton({ label, onPress, icon, tone = 'accent' }: { label: string; onPress: () => void; icon?: IconName; tone?: 'accent' | 'danger' | 'muted' }) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.danger : tone === 'muted' ? colors.mutedText : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: minTouchSize, paddingHorizontal: spacing.md, flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}
    >
      {icon ? <Ionicons name={icon} size={18} color={color} /> : null}
      <AppText variant="button" style={{ color, textAlign: 'center' }}>{label}</AppText>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

const MINUTE_STEP = 5;
const pad = (value: number) => String(value).padStart(2, '0');

/** Any time of day. The arrows move minutes by 5; typing allows every minute. */
export function ClockPicker({ value, onChange }: { value: string; onChange: (time: string) => void }) {
  const hour24 = Number(value.slice(0, 2));
  const minute = Number(value.slice(3, 5));
  const pm = hour24 >= 12;
  const set = (h: number, m: number) => onChange(`${pad(((h % 24) + 24) % 24)}:${pad(((m % 60) + 60) % 60)}`);
  const snapped = (up: boolean) => (up ? Math.floor(minute / MINUTE_STEP) + 1 : Math.ceil(minute / MINUTE_STEP) - 1) * MINUTE_STEP;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.md }}>
      <Wheel
        value={hour24 % 12 || 12}
        show={String(hour24 % 12 || 12)}
        min={1}
        max={12}
        label={t('timePicker.hour')}
        up={() => set(hour24 + 1, minute)}
        down={() => set(hour24 - 1, minute)}
        upLabel={t('timePicker.hourUp')}
        downLabel={t('timePicker.hourDown')}
        onType={(h) => set((h % 12) + (pm ? 12 : 0), minute)}
      />
      <AppText variant="timer" importantForAccessibility="no">:</AppText>
      <Wheel
        value={minute}
        show={pad(minute)}
        min={0}
        max={59}
        label={t('timePicker.minute')}
        up={() => set(hour24, snapped(true))}
        down={() => set(hour24, snapped(false))}
        upLabel={t('timePicker.minuteUp')}
        downLabel={t('timePicker.minuteDown')}
        onType={(m) => set(hour24, m)}
      />
      <View style={{ gap: spacing.sm }}>
        <Chip label={t('common.am')} selected={!pm} onPress={() => pm && set(hour24 - 12, minute)} />
        <Chip label={t('common.pm')} selected={pm} onPress={() => !pm && set(hour24 + 12, minute)} />
      </View>
    </View>
  );
}

function Wheel({ value, show, min, max, label, up, down, upLabel, downLabel, onType }: { value: number; show: string; min: number; max: number; label: string; up: () => void; down: () => void; upLabel: string; downLabel: string; onType: (n: number) => void }) {
  const { colors, text } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const arrow = (icon: IconName, name: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={() => { setDraft(null); onPress(); }} style={({ pressed }) => ({ width: 84, height: minTouchSize, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Ionicons name={icon} size={26} color={colors.accent} />
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center' }}>
      {arrow('chevron-up', upLabel, up)}
      <TextInput
        value={draft ?? show}
        onChangeText={(typed) => {
          const digits = typed.replace(/\D/g, '').slice(0, 2);
          setDraft(digits);
          const n = Number(digits);
          if (digits !== '' && n >= min && n <= max && n !== value) onType(n);
        }}
        onBlur={() => setDraft(null)}
        accessibilityLabel={label}
        keyboardType="number-pad"
        maxLength={2}
        selectTextOnFocus
        style={[text.timer, { color: colors.text, width: 92, minHeight: 72, textAlign: 'center', backgroundColor: colors.background, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, padding: 0 }]}
      />
      {arrow('chevron-down', downLabel, down)}
    </View>
  );
}

/** A row that shows a time and opens the picker in a sheet. */
export function TimeRow({ label, hint, value, onChange }: { label: string; hint?: string; value: string; onChange: (time: string) => void }) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <Field label={label} hint={hint}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${clockText(value)}`}
          accessibilityHint={t('onboarding.tapToChange')}
          onPress={() => setDraft(value)}
          style={({ pressed }) => ({ minHeight: minTouchSize, paddingHorizontal: spacing.lg, borderRadius: radius.button, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
        >
          <AppText variant="bodyStrong" tone="accent">{clockText(value)}</AppText>
        </Pressable>
      </Field>
      <BottomSheet visible={draft !== null} onClose={() => setDraft(null)} title={label} closeLabel={t('common.cancel')}>
        <View style={{ gap: spacing.xl }}>
          {draft !== null ? <ClockPicker value={draft} onChange={setDraft} /> : null}
          <PrimaryButton label={t('common.done')} onPress={() => { if (draft !== null) onChange(draft); setDraft(null); }} />
        </View>
      </BottomSheet>
    </>
  );
}
