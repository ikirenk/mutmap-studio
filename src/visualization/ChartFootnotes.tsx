import React from 'react';
import { TruncatedFootnoteEntry } from './labelFormat';

export interface ChartFootnotesProps {
  footnotes: TruncatedFootnoteEntry[];
  width: number;
  bottomY: number;
  fontFamily: string;
  fontSize?: number;
  marginLeft?: number;
  marginRight?: number;
}

function wrapFootnoteLines(
  footnotes: TruncatedFootnoteEntry[],
  maxCharsPerLine: number,
): string[] {
  if (footnotes.length === 0) return [];
  const entries = footnotes.map((f) => `[${f.index}] ${f.fullLabel}`);
  const lines: string[] = [];
  let current = '';

  for (const part of entries) {
    if (!current) {
      current = part;
    } else if (current.length + 3 + part.length <= maxCharsPerLine) {
      current += ` · ${part}`;
    } else {
      lines.push(current);
      current = part;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function estimateFootnoteHeight(
  footnotes: TruncatedFootnoteEntry[],
  width: number,
  fontSize = 8.5,
  marginLeft = 64,
  marginRight = 64,
): number {
  if (footnotes.length === 0) return 0;
  const usableWidth = Math.max(200, width - marginLeft - marginRight);
  const maxChars = Math.max(40, Math.floor(usableWidth / (fontSize * 0.54)));
  const lines = wrapFootnoteLines(footnotes, maxChars);
  const lineH = fontSize + 4;
  return 14 + lines.length * lineH + 6;
}

/**
 * Pure SVG bottom footnote list for truncated long mutation labels.
 */
export const ChartFootnotes: React.FC<ChartFootnotesProps> = ({
  footnotes,
  width,
  bottomY,
  fontFamily,
  fontSize = 8.5,
  marginLeft = 64,
  marginRight = 64,
}) => {
  if (footnotes.length === 0) return null;

  const usableWidth = Math.max(200, width - marginLeft - marginRight);
  const maxChars = Math.max(40, Math.floor(usableWidth / (fontSize * 0.54)));
  const lines = wrapFootnoteLines(footnotes, maxChars);
  const lineH = fontSize + 4;
  const totalHeight = 14 + lines.length * lineH + 6;
  const startY = bottomY - totalHeight;

  return (
    <g id="layer-footnotes">
      <line
        x1={marginLeft}
        y1={startY}
        x2={width - marginRight}
        y2={startY}
        stroke="#e2e8f0"
        strokeWidth={1}
      />
      {lines.map((line, idx) => (
        <text
          key={`fn-line-${idx}`}
          x={marginLeft}
          y={startY + 12 + idx * lineH}
          textAnchor="start"
          dominantBaseline="hanging"
          fontFamily={fontFamily}
          fontSize={fontSize}
          fill="#475569"
        >
          {line}
        </text>
      ))}
    </g>
  );
};
