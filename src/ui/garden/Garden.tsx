/** Ready-to-use pictures: the scene, the growing flower, a star and rings. */
import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

import type { SceneData } from '../../services';
import { useReduceMotion } from '../hooks/useReduceMotion';
import { useTheme } from '../theme';
import { SceneCanvas } from './SceneCanvas';
import { buildScene, circle, constellationShapes, growingFlower, ringShapes, starPath } from './shapes';
import type { ConstellationId, Shape } from './shapes';

interface GardenProps {
  data: SceneData;
  width: number;
  height: number;
  night: boolean;
  topInset?: number;
  /** Part of the bottom that something else covers. */
  bottomInset?: number;
  label?: string;
}

export function Garden({ data, width, height, night, topInset = 0, bottomInset = 0, label }: GardenProps) {
  const scene = useMemo(
    () => buildScene({ width, height, night, topInset, bottomInset, flowers: data.flowers, stars: data.stars, constellations: data.constellations }),
    [data, width, height, night, topInset, bottomInset],
  );
  return (
    <View accessible={label !== undefined} accessibilityRole="image" accessibilityLabel={label} style={{ width, height, overflow: 'hidden' }}>
      <SceneCanvas width={width} height={height} still={scene.still} twinkle={scene.twinkle} />
    </View>
  );
}

/** S-12 and S-13: the flower inside a progress ring. The picture only changes in small steps. */
export function FocusFlower({ seed, plannedMin, progress, size, ring = true }: { seed: number; plannedMin: number; progress: number; size: number; ring?: boolean }) {
  const { colors } = useTheme();
  const step = Math.floor(progress * 200) / 200;
  const shapes = useMemo(() => {
    const list: Shape[] = [{ kind: 'path', d: circle(size / 2, size / 2, size * 0.43), fill: colors.surface }];
    if (ring) list.push(...ringShapes(size / 2, size / 2, size * 0.465, size * 0.028, step, colors.border, colors.accent));
    // The plant is drawn a little smaller than the circle and sits on its lower part.
    const inner = growingFlower(seed, plannedMin, progress >= 1 ? 1 : step, size, size);
    return { back: list, plant: inner };
  }, [seed, plannedMin, step, progress, size, ring, colors]);
  return (
    <View style={{ width: size, height: size }}>
      <SceneCanvas width={size} height={size} still={shapes.back} />
      <View style={{ position: 'absolute', top: size * 0.015, transform: [{ scale: 0.7 }] }}>
        <SceneCanvas width={size} height={size} still={shapes.plant} />
      </View>
    </View>
  );
}

export function StarPicture({ size, faint }: { size: number; faint?: boolean }) {
  const shapes = useMemo<Shape[]>(() => {
    const c = size / 2;
    const r = size * (faint ? 0.3 : 0.42);
    return [
      ...(faint ? [] : [
        { kind: 'path' as const, d: circle(c, c, size * 0.48), fill: '#F5D76E', opacity: 0.08 },
        { kind: 'path' as const, d: circle(c, c, size * 0.34), fill: '#F5D76E', opacity: 0.12 },
      ]),
      { kind: 'path', d: starPath(c, c, r), fill: '#F5D76E', opacity: faint ? 0.4 : 1 },
    ];
  }, [size, faint]);
  return <SceneCanvas width={size} height={size} still={shapes} />;
}

export function ConstellationPicture({ id, size }: { id: ConstellationId; size: number }) {
  const shapes = useMemo(() => constellationShapes(id, size * 0.1, size * 0.1, size * 0.8, size * 0.035, 1), [id, size]);
  return <SceneCanvas width={size} height={size} still={shapes} />;
}

export function Ring({ size, progress, children, width = 0.07 }: { size: number; progress: number; width?: number; children?: React.ReactNode }) {
  const { colors } = useTheme();
  const shapes = useMemo(
    () => ringShapes(size / 2, size / 2, size * (0.5 - width / 2 - 0.01), size * width, progress, colors.border, colors.accent),
    [size, progress, width, colors],
  );
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute' }}>
        <SceneCanvas width={size} height={size} still={shapes} />
      </View>
      {children}
    </View>
  );
}

/** Fades and grows its content in once, under 400 ms; still with reduce motion (PRD 8.4). */
export function Reveal({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  const reduceMotion = useReduceMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduceMotion) {
      value.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(value, { toValue: 1, duration: 380, delay, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [value, delay, reduceMotion]);
  return (
    <Animated.View style={{ opacity: value, transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>
      {children}
    </Animated.View>
  );
}
