/** Draws a list of shapes with Skia (Android and iPhone). The web version is SceneCanvas.web.tsx. */
import React, { memo, useMemo } from 'react';
import { Canvas, Group, Paint, Picture, Skia, StrokeCap, TileMode, PaintStyle } from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';

import type { Shape } from './shapes';
import { useTwinkle } from './useTwinkle';

function record(shapes: readonly Shape[], width: number, height: number): SkPicture {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, height));
  for (const shape of shapes) {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    if (shape.kind === 'gradient') {
      paint.setShader(
        Skia.Shader.MakeLinearGradient(
          { x: 0, y: shape.y },
          { x: 0, y: shape.y + shape.height },
          shape.colors.map((c) => Skia.Color(c)),
          shape.stops,
          TileMode.Clamp,
        ),
      );
      canvas.drawRect(Skia.XYWHRect(shape.x, shape.y, shape.width, shape.height), paint);
      continue;
    }
    const path = Skia.Path.MakeFromSVGString(shape.d);
    if (!path) continue;
    paint.setColor(Skia.Color(shape.fill ?? shape.stroke ?? '#000000'));
    paint.setAlphaf(shape.opacity ?? 1);
    if (shape.stroke) {
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(shape.strokeWidth ?? 1);
      if (shape.round) paint.setStrokeCap(StrokeCap.Round);
    }
    canvas.drawPath(path, paint);
  }
  return recorder.finishRecordingAsPicture();
}

export interface SceneCanvasProps {
  width: number;
  height: number;
  still: readonly Shape[];
  twinkle?: readonly (readonly Shape[])[];
}

export const SceneCanvas = memo(function SceneCanvas({ width, height, still, twinkle }: SceneCanvasProps) {
  const base = useMemo(() => record(still, width, height), [still, width, height]);
  const groups = useMemo(() => (twinkle ?? []).map((g) => record(g, width, height)), [twinkle, width, height]);
  const opacities = useTwinkle(groups.length);
  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Picture picture={base} />
      {groups.map((picture, index) => (
        <Group key={index} layer={<Paint opacity={opacities[index] ?? 1} />}>
          <Picture picture={picture} />
        </Group>
      ))}
    </Canvas>
  );
});
