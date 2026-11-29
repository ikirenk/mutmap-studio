import React from 'react';
import { SymbolShape } from '../types/schema';

export interface MutationSymbolProps {
  shape: SymbolShape;
  cx: number;
  cy: number;
  size: number;
  color: string;
  strokeWidth?: number;
  isMultiplier?: boolean;
  rotation?: number;
}

const OPEN_SHAPES = new Set<SymbolShape>([
  'circle-open',
  'square-open',
  'diamond-open',
  'triangle-up-open',
]);

function renderShapePrimitive(
  shape: SymbolShape,
  cx: number,
  cy: number,
  r: number,
  color: string,
  strokeWidth: number,
  forceHollowOuter = false,
): React.ReactNode {
  const filledStroke = '#111827';
  const fillCol = forceHollowOuter ? '#ffffff' : color;
  const strokeCol = forceHollowOuter ? color : filledStroke;
  const strokeW = forceHollowOuter ? strokeWidth : strokeWidth * 0.55;

  switch (shape) {
    case 'circle-filled':
      return (
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={strokeW}
        />
      );

    case 'circle-open':
      return (
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="#ffffff"
          stroke={color}
          strokeWidth={strokeWidth}
        />
      );

    case 'square-filled': {
      const side = r * 1.75;
      return (
        <rect
          x={cx - side / 2}
          y={cy - side / 2}
          width={side}
          height={side}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={strokeW}
        />
      );
    }

    case 'square-open': {
      const side = r * 1.75;
      return (
        <rect
          x={cx - side / 2}
          y={cy - side / 2}
          width={side}
          height={side}
          fill="#ffffff"
          stroke={color}
          strokeWidth={strokeWidth}
        />
      );
    }

    case 'square-nested': {
      // Two overlapping offset squares: bottom-right top-left corner sits at upper-left square center,
      // and the intersecting quadrant is filled solid with color (classic Indel marker).
      const s = r * 1.38;
      const x1 = cx - s * 0.75;
      const y1 = cy - s * 0.75;
      const x2 = cx - s * 0.25;
      const y2 = cy - s * 0.25;
      const sw = strokeWidth * 0.95;
      return (
        <g>
          <rect x={x1} y={y1} width={s} height={s} fill="#ffffff" stroke={color} strokeWidth={sw} />
          <rect x={x2} y={y2} width={s} height={s} fill="#ffffff" stroke={color} strokeWidth={sw} />
          <rect
            x={x2}
            y={y2}
            width={s * 0.5}
            height={s * 0.5}
            fill={forceHollowOuter ? '#ffffff' : color}
            stroke={forceHollowOuter ? color : 'none'}
            strokeWidth={forceHollowOuter ? sw * 0.7 : 0}
          />
        </g>
      );
    }

    case 'diamond-filled': {
      const d = r * 1.25;
      const pts = `${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`;
      return (
        <polygon
          points={pts}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={strokeW}
        />
      );
    }

    case 'diamond-open': {
      const d = r * 1.25;
      const pts = `${cx},${cy - d} ${cx + d},${cy} ${cx},${cy + d} ${cx - d},${cy}`;
      return (
        <polygon
          points={pts}
          fill="#ffffff"
          stroke={color}
          strokeWidth={strokeWidth}
        />
      );
    }

    case 'triangle-up-filled': {
      const h = r * 1.15;
      const w = r * 1.15;
      const pts = `${cx},${cy - h} ${cx + w},${cy + h * 0.85} ${cx - w},${cy + h * 0.85}`;
      return (
        <polygon
          points={pts}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={strokeW}
        />
      );
    }

    case 'triangle-up-open': {
      const h = r * 1.15;
      const w = r * 1.15;
      const pts = `${cx},${cy - h} ${cx + w},${cy + h * 0.85} ${cx - w},${cy + h * 0.85}`;
      return (
        <polygon
          points={pts}
          fill="#ffffff"
          stroke={color}
          strokeWidth={strokeWidth}
        />
      );
    }

    case 'triangle-down-filled': {
      const h = r * 1.15;
      const w = r * 1.15;
      const pts = `${cx - w},${cy - h * 0.85} ${cx + w},${cy - h * 0.85} ${cx},${cy + h}`;
      return (
        <polygon
          points={pts}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={strokeW}
        />
      );
    }

    case 'arrow-short': {
      const stemW = r * 0.34;
      const topY = cy - r * 1.1;
      const shoulderY = cy - r * 0.05;
      const headW = r * 1.05;
      const tipY = cy + r * 1.15;
      const pts = [
        `${cx - stemW},${topY}`,
        `${cx + stemW},${topY}`,
        `${cx + stemW},${shoulderY}`,
        `${cx + headW},${shoulderY}`,
        `${cx},${tipY}`,
        `${cx - headW},${shoulderY}`,
        `${cx - stemW},${shoulderY}`,
      ].join(' ');
      return (
        <polygon
          points={pts}
          fill={fillCol}
          stroke={strokeCol}
          strokeWidth={forceHollowOuter ? strokeWidth * 0.9 : strokeWidth * 0.45}
          strokeLinejoin="round"
        />
      );
    }

    case 'cross': {
      const d = r * 0.9;
      return (
        <g stroke={color} strokeWidth={strokeWidth * 1.2} strokeLinecap="round">
          <line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} />
          <line x1={cx + d} y1={cy - d} x2={cx - d} y2={cy + d} />
        </g>
      );
    }
  }
}

/**
 * Pure SVG vector symbol renderer (no CSS classes, explicit SVG presentation attributes
 * so exports open identically in Adobe Illustrator, Inkscape, and Chrome).
 * When `isMultiplier` is true, renders a concentric nested version of the exact same shape.
 */
export const MutationSymbol: React.FC<MutationSymbolProps> = ({
  shape,
  cx,
  cy,
  size,
  color,
  strokeWidth = 1.6,
  isMultiplier = false,
  rotation = 0,
}) => {
  const wrapRotation = (node: React.ReactNode) =>
    Math.abs(rotation) > 0.01 ? (
      <g transform={`rotate(${rotation}, ${cx}, ${cy})`}>{node}</g>
    ) : (
      <>{node}</>
    );

  if (!isMultiplier) {
    return wrapRotation(renderShapePrimitive(shape, cx, cy, size, color, strokeWidth));
  }

  if (shape === 'cross') {
    return wrapRotation(
      <g>
        <circle
          cx={cx}
          cy={cy}
          r={size * 1.25}
          fill="#ffffff"
          stroke={color}
          strokeWidth={strokeWidth * 0.9}
        />
        {renderShapePrimitive('cross', cx, cy, size * 0.82, color, strokeWidth)}
      </g>,
    );
  }

  if (shape === 'square-nested') {
    const outerSide = size * 2.55;
    return wrapRotation(
      <g>
        <rect
          x={cx - outerSide / 2}
          y={cy - outerSide / 2}
          width={outerSide}
          height={outerSide}
          fill="#ffffff"
          stroke={color}
          strokeWidth={strokeWidth * 0.9}
        />
        {renderShapePrimitive('square-nested', cx, cy, size * 0.9, color, strokeWidth * 0.95)}
      </g>,
    );
  }

  const outerRadius = size * 1.32;
  const innerRadius = OPEN_SHAPES.has(shape) ? size * 0.72 : size * 0.7;

  return wrapRotation(
    <g>
      {renderShapePrimitive(shape, cx, cy, outerRadius, color, strokeWidth * 0.95, true)}
      {renderShapePrimitive(shape, cx, cy, innerRadius, color, strokeWidth * 0.85, false)}
    </g>,
  );
};
