/** Web version of SceneCanvas: the same shapes as SVG. */
import React, { memo, useId } from 'react';

import type { SceneCanvasProps } from './SceneCanvas';
import type { Shape } from './shapes';
import { useReduceMotion } from '../hooks/useReduceMotion';

function Draw({ shapes, prefix }: { shapes: readonly Shape[]; prefix: string }) {
  return (
    <>
      {shapes.map((shape, index) =>
        shape.kind === 'gradient' ? (
          <g key={index}>
            <defs>
              <linearGradient id={`${prefix}-${index}`} x1="0" y1="0" x2="0" y2="1">
                {shape.colors.map((color, i) => (
                  <stop key={i} offset={shape.stops[i]} stopColor={color} />
                ))}
              </linearGradient>
            </defs>
            <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} fill={`url(#${prefix}-${index})`} />
          </g>
        ) : (
          <path
            key={index}
            d={shape.d}
            fill={shape.stroke ? 'none' : shape.fill}
            stroke={shape.stroke}
            strokeWidth={shape.strokeWidth}
            strokeLinecap={shape.round ? 'round' : undefined}
            opacity={shape.opacity}
          />
        ),
      )}
    </>
  );
}

export const SceneCanvas = memo(function SceneCanvas({ width, height, still, twinkle }: SceneCanvasProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const reduceMotion = useReduceMotion();
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden style={{ display: 'block' }}>
      <Draw shapes={still} prefix={id} />
      {(twinkle ?? []).map((group, index) => (
        <g key={index}>
          {reduceMotion ? null : (
            <animate
              attributeName="opacity"
              values="1;0.55;1"
              dur={`${4 + index * 1.3}s`}
              begin={`${index * 0.9}s`}
              repeatCount="indefinite"
            />
          )}
          <Draw shapes={group} prefix={`${id}t${index}`} />
        </g>
      ))}
    </svg>
  );
});
