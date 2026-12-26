/** S-31 Maths mission (FR-AL-19, FR-AL-20) */
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Animated, Pressable, View } from 'react-native';

import { rules } from '../../../config/rules';
import { answerMaths, startMaths } from '../../domain/missions';
import { haptic, missionInput } from '../../services';
import { t } from '../../text';
import { AppText, PrimaryButton } from '../components';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { fontFamilies, radius, spacing, useTheme } from '../theme';
import { recall, remember } from './progress';

const ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['clear', '0', 'back']];
const MAX_DIGITS = 5;

export function MathsMission({ progressKey, level, count, onDone }: { progressKey: string | null; level: number; count: number; onDone: () => void }) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [state, setState] = useState(() => recall(progressKey, `maths ${level} ${count}`, () => startMaths(level, count, Math.random)));
  const [answer, setAnswer] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [shift] = useState(() => new Animated.Value(0));

  const press = (key: string) => {
    missionInput();
    setMessage(null);
    if (key === 'clear') setAnswer('');
    else if (key === 'back') setAnswer((a) => a.slice(0, -1));
    else setAnswer((a) => (a.length < MAX_DIGITS ? a + key : a));
  };

  const check = () => {
    if (answer === '' || state.done) return;
    missionInput();
    const next = answerMaths(state, Number(answer), level, Math.random, rules.alarms.mathsMaxWrongTries);
    setAnswer('');
    if (next.solved === state.solved) {
      void haptic('error');
      setMessage(t(next.problem === state.problem ? 'mission.mathsWrong' : 'mission.newProblem'));
      if (!reduceMotion) {
        Animated.sequence([12, -12, 8, -8, 0].map((toValue) => Animated.timing(shift, { toValue, duration: 55, useNativeDriver: true }))).start();
      }
    } else void haptic('light');
    setState(next);
    remember(progressKey, `maths ${level} ${count}`, next);
    if (next.done) onDone();
  };

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <AppText tone="muted">{t('mission.mathsProgress', { current: Math.min(state.solved + 1, state.total), total: state.total })}</AppText>
        <AppText accessibilityLiveRegion="polite" adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 46, lineHeight: 58, fontFamily: fontFamilies.extraBold }}>{state.problem.question}</AppText>
        <Animated.View style={{ transform: [{ translateX: shift }], minWidth: 180, minHeight: 68, borderRadius: radius.card, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
          <AppText accessibilityLabel={`${t('mission.answerLabel')} ${answer}`} style={{ fontSize: 38, lineHeight: 48, fontFamily: fontFamilies.bold }}>{answer || ' '}</AppText>
        </Animated.View>
        <AppText accessibilityLiveRegion="assertive" tone="warning" style={{ minHeight: 24 }}>{message ?? ' '}</AppText>
      </View>
      <View style={{ gap: spacing.sm }}>
        {ROWS.map((row) => (
          <View key={row.join('')} style={{ flexDirection: 'row', gap: spacing.sm }}>
            {row.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === 'clear' ? t('mission.mathsClear') : key === 'back' ? t('mission.mathsDelete') : t('mission.mathsKey', { digit: key })}
                onPress={() => press(key)}
                style={({ pressed }) => ({ flex: 1, minHeight: 58, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.border : colors.surface })}
              >
                {key === 'back' ? <Ionicons name="backspace-outline" size={26} color={colors.text} /> : <AppText variant={key === 'clear' ? 'button' : 'heading'}>{key === 'clear' ? t('mission.mathsClear') : key}</AppText>}
              </Pressable>
            ))}
          </View>
        ))}
        <PrimaryButton label={t('mission.mathsCheck')} disabled={answer === ''} onPress={check} style={{ minHeight: 58 }} />
      </View>
    </View>
  );
}
