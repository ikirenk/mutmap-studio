import React, { useState } from 'react';
import { useT } from '../i18n/translations';
import {
  LabelCoord,
  LegendPosition,
  MUTATION_TYPES,
  MutationRecord,
  MutationType,
  StyleConfig,
  SymbolShape,
  getEffectiveCanvasSize,
} from '../types/schema';
import { MutationSymbol } from './symbols';

export interface ChartLegendProps {
  svgRef?: React.RefObject<SVGSVGElement>;
  style: StyleConfig;
  mutations: MutationRecord[];
  activeTypes?: MutationType[];
  manualPosition?: LabelCoord | null;
  onCommitPosition?: (coord: LabelCoord) => void;
  onResetPosition?: () => void;
  multiplierLegend?: {
    shape: SymbolShape;
    unit: number;
    label: string;
    isMultiplier?: boolean;
  };
}

export interface LegendBoxGeometry {
  boxW: number;
  boxH: number;
  x: number;
  y: number;
}

export interface LegendSafeInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * Computes the bounding box of the legend in SVG canvas coordinates, matching ChartLegend rendering.
 */
export function estimateLegendBox(
  style: StyleConfig,
  mutations: MutationRecord[],
  activeTypes?: MutationType[],
  multiplierLabel?: string,
): LegendBoxGeometry | null {
  if (style.legendPosition === 'hidden') return null;

  const typesToShow = activeTypes ?? [...MUTATION_TYPES];
  const countsByType = new Map<MutationType, number>();
  for (const m of mutations) {
    countsByType.set(m.mutation_type, (countsByType.get(m.mutation_type) ?? 0) + 1);
  }

  const fontSize = style.legendFontSize;
  const rowHeight = Math.max(18, fontSize + 7);
  const paddingX = 12;
  const paddingY = 10;

  const labels = typesToShow.map((typeName) => {
    const count = countsByType.get(typeName) ?? 0;
    return style.legendShowCounts ? `${typeName} (${count})` : typeName;
  });
  if (multiplierLabel) {
    labels.push(multiplierLabel);
  }

  const { width: canvasW, height: canvasH } = getEffectiveCanvasSize(style);

  if (style.legendPosition === 'bottom-center') {
    const itemWidths = labels.map((l) => l.length * fontSize * 0.58 + 30);
    const totalW = Math.min(
      canvasW - 40,
      itemWidths.reduce((a, b) => a + b, 0) + paddingX * 2,
    );
    const boxW = Math.max(260, totalW);
    const innerH = rowHeight;
    const x = (canvasW - boxW) / 2;
    let cursorX = x + paddingX;
    let extraRows = 0;
    itemWidths.forEach((w, idx) => {
      if (cursorX + w > x + boxW - paddingX && idx > 0) {
        cursorX = x + paddingX;
        extraRows += 1;
      }
      cursorX += w;
    });
    const boxH = innerH + extraRows * rowHeight + paddingY * 2;
    const y = canvasH - boxH - 12;
    return { boxW, boxH, x, y };
  }

  const maxLabelLen = Math.max(...labels.map((l) => l.length), 10);
  const boxW = Math.ceil(maxLabelLen * fontSize * 0.58 + 44);
  const extraRows = multiplierLabel ? 1 : 0;
  const boxH =
    (typesToShow.length + extraRows) * rowHeight +
    paddingY * 2 +
    16 +
    (multiplierLabel ? 6 : 0);

  const posMap: Record<
    Exclude<LegendPosition, 'hidden' | 'bottom-center'>,
    { x: number; y: number }
  > = {
    'top-right': { x: canvasW - boxW - 22, y: 18 },
    'top-left': { x: 22, y: 18 },
    'bottom-right': { x: canvasW - boxW - 22, y: canvasH - boxH - 18 },
    'bottom-left': { x: 22, y: canvasH - boxH - 18 },
  };

  const pos = posMap[style.legendPosition];
  return { boxW, boxH, x: pos.x, y: pos.y };
}

/**
 * Reserves chart margin insets so bars, clusters, and labels avoid sitting underneath the legend.
 */
export function computeLegendSafeInsets(
  style: StyleConfig,
  mutations: MutationRecord[],
  manualLegendPosition: LabelCoord | null | undefined,
  multiplierLabel?: string,
): LegendSafeInsets {
  const zero = { top: 0, bottom: 0, left: 0, right: 0 };
  if (!style.avoidLegendOverlap || style.legendPosition === 'hidden') {
    return zero;
  }

  const box = estimateLegendBox(style, mutations, undefined, multiplierLabel);
  if (!box) return zero;

  const { width: canvasW, height: canvasH } = getEffectiveCanvasSize(style);
  const maxSideInset = Math.max(0, Math.floor((canvasW - 360) * 0.45));
  const maxVertInset = Math.max(0, Math.floor((canvasH - 260) * 0.42));

  if (!manualLegendPosition) {
    switch (style.legendPosition) {
      case 'top-right':
      case 'bottom-right':
        return { ...zero, right: Math.min(maxSideInset, box.boxW + 18) };
      case 'top-left':
      case 'bottom-left':
        return { ...zero, left: Math.min(maxSideInset, box.boxW + 18) };
      case 'bottom-center':
        return { ...zero, bottom: Math.min(maxVertInset, box.boxH + 12) };
      default:
        return zero;
    }
  }

  const posX = manualLegendPosition.x;
  const posY = manualLegendPosition.y;
  const centerX = posX + box.boxW / 2;
  const centerY = posY + box.boxH / 2;

  if (posX >= canvasW * 0.62) {
    return {
      ...zero,
      right: Math.min(maxSideInset, Math.max(0, Math.ceil(canvasW - posX - 36))),
    };
  }
  if (posX + box.boxW <= canvasW * 0.38) {
    return {
      ...zero,
      left: Math.min(maxSideInset, Math.max(0, Math.ceil(posX + box.boxW - 36))),
    };
  }
  if (centerY <= canvasH * 0.4) {
    return {
      ...zero,
      top: Math.min(maxVertInset, Math.max(0, Math.ceil(posY + box.boxH - 12))),
    };
  }
  if (centerY >= canvasH * 0.6 || centerX > 0) {
    return {
      ...zero,
      bottom: Math.min(maxVertInset, Math.max(0, Math.ceil(canvasH - posY - 12))),
    };
  }
  return zero;
}

function clientToSvgPoint(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: clientX, y: clientY };
  const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
  return { x: pt.x, y: pt.y };
}

export const ChartLegend: React.FC<ChartLegendProps> = ({
  svgRef,
  style,
  mutations,
  activeTypes,
  manualPosition,
  onCommitPosition,
  onResetPosition,
  multiplierLegend,
}) => {
  const { t } = useT();
  const [dragging, setDragging] = useState<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const [hovered, setHovered] = useState(false);

  if (style.legendPosition === 'hidden') return null;

  const typesToShow = activeTypes ?? [...MUTATION_TYPES];
  const countsByType = new Map<MutationType, number>();
  for (const m of mutations) {
    countsByType.set(m.mutation_type, (countsByType.get(m.mutation_type) ?? 0) + 1);
  }

  const fontSize = style.legendFontSize;
  const rowHeight = Math.max(18, fontSize + 7);
  const paddingX = 12;
  const paddingY = 10;

  const entries = typesToShow.map((typeName) => {
    const count = countsByType.get(typeName) ?? 0;
    const label = style.legendShowCounts ? `${typeName} (${count})` : typeName;
    return { type: typeName, label, count };
  });

  const canDrag = Boolean(svgRef && onCommitPosition);
  const { width: canvasW, height: canvasH } = getEffectiveCanvasSize(style);

  const bindDragHandlers = (autoX: number, autoY: number, boxW: number, boxH: number) => {
    const curX = dragging ? dragging.x : (manualPosition?.x ?? autoX);
    const curY = dragging ? dragging.y : (manualPosition?.y ?? autoY);
    const dx = curX - autoX;
    const dy = curY - autoY;

    return {
      dx,
      dy,
      isManual: Boolean(manualPosition),
      isDrag: Boolean(dragging),
      handlers: {
        style: canDrag ? { cursor: dragging ? 'grabbing' : 'grab' } : undefined,
        onPointerDown: (e: React.PointerEvent<SVGGElement>) => {
          if (!canDrag || e.button !== 0 || !svgRef?.current) return;
          e.stopPropagation();
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
          setDragging({
            x: curX,
            y: curY,
            offsetX: curX - ptr.x,
            offsetY: curY - ptr.y,
          });
        },
        onPointerMove: (e: React.PointerEvent<SVGGElement>) => {
          if (!dragging || !svgRef?.current) return;
          const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
          const nextX = Math.max(
            6,
            Math.min(canvasW - boxW - 6, ptr.x + dragging.offsetX),
          );
          const nextY = Math.max(
            6,
            Math.min(canvasH - boxH - 6, ptr.y + dragging.offsetY),
          );
          setDragging((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));
        },
        onPointerUp: (e: React.PointerEvent<SVGGElement>) => {
          if (!dragging) return;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          onCommitPosition?.({
            x: Math.round(dragging.x * 10) / 10,
            y: Math.round(dragging.y * 10) / 10,
          });
          setDragging(null);
        },
        onDoubleClick: (e: React.PointerEvent<SVGGElement> | React.MouseEvent<SVGGElement>) => {
          if (!onResetPosition) return;
          e.stopPropagation();
          onResetPosition();
        },
        onMouseEnter: () => setHovered(true),
        onMouseLeave: () => setHovered(false),
      },
    };
  };

  if (style.legendPosition === 'bottom-center') {
    const horizontalItems: Array<{
      key: string;
      shape: SymbolShape;
      size: number;
      color: string;
      label: string;
      isMultiplier?: boolean;
    }> = entries.map((entry) => {
      const st = style.mutationStyles[entry.type];
      return {
        key: entry.type,
        shape: st.shape,
        size: Math.min(6, st.size),
        color: st.color,
        label: entry.label,
      };
    });
    if (multiplierLegend) {
      horizontalItems.push({
        key: '__multiplier__',
        shape: multiplierLegend.shape,
        size: 6,
        color: '#334155',
        label: multiplierLegend.label,
        isMultiplier: multiplierLegend.isMultiplier,
      });
    }

    const itemWidths = horizontalItems.map((e) => e.label.length * fontSize * 0.58 + 30);
    const totalW = Math.min(
      canvasW - 40,
      itemWidths.reduce((a, b) => a + b, 0) + paddingX * 2,
    );
    const boxW = Math.max(260, totalW);
    const boxH = rowHeight + paddingY * 2;
    const x = (canvasW - boxW) / 2;
    const y = canvasH - boxH - 12;

    let cursorX = x + paddingX;
    const rows: Array<{
      item: (typeof horizontalItems)[number];
      cx: number;
      cy: number;
    }> = [];
    let currentY = y + paddingY + rowHeight / 2;

    horizontalItems.forEach((item, idx) => {
      const w = itemWidths[idx];
      if (cursorX + w > x + boxW - paddingX && idx > 0) {
        cursorX = x + paddingX;
        currentY += rowHeight;
      }
      rows.push({ item, cx: cursorX + 7, cy: currentY });
      cursorX += w;
    });

    const adjustedBoxH = currentY - (y + paddingY + rowHeight / 2) + rowHeight + paddingY * 2;
    const adjustedY = canvasH - adjustedBoxH - 12;
    const dyOffset = adjustedY - y;
    const dragState = bindDragHandlers(x, adjustedY, boxW, adjustedBoxH);

    return (
      <g
        id="layer-legend"
        transform={
          dragState.dx !== 0 || dragState.dy !== 0
            ? `translate(${dragState.dx.toFixed(1)}, ${dragState.dy.toFixed(1)})`
            : undefined
        }
        {...dragState.handlers}
      >
        <rect
          x={x}
          y={adjustedY}
          width={boxW}
          height={adjustedBoxH}
          rx={6}
          ry={6}
          fill="#ffffff"
          fillOpacity={0.95}
          stroke={dragState.isDrag ? '#4f46e5' : '#cbd5e1'}
          strokeWidth={dragState.isDrag ? 1.5 : 1}
        />
        {canDrag && (hovered || dragState.isManual || dragState.isDrag) && (
          <rect
            data-export-ignore="true"
            x={x - 2}
            y={adjustedY - 2}
            width={boxW + 4}
            height={adjustedBoxH + 4}
            rx={8}
            fill="none"
            stroke="#4f46e5"
            strokeWidth={1}
            strokeDasharray={dragState.isManual && !dragState.isDrag ? '3,2' : undefined}
          />
        )}
        {rows.map(({ item, cx, cy }) => (
          <g key={item.key}>
            <MutationSymbol
              shape={item.shape}
              cx={cx}
              cy={cy + dyOffset}
              size={item.size}
              color={item.color}
              isMultiplier={item.isMultiplier}
            />
            <text
              x={cx + 12}
              y={cy + dyOffset}
              dominantBaseline="central"
              fontFamily={style.fontFamily}
              fontSize={fontSize}
              fill="#1e293b"
            >
              {item.label}
            </text>
          </g>
        ))}
      </g>
    );
  }

  const allLabels = multiplierLegend
    ? [...entries.map((e) => e.label), multiplierLegend.label]
    : entries.map((e) => e.label);
  const maxLabelLen = Math.max(...allLabels.map((l) => l.length), 10);
  const boxW = Math.ceil(maxLabelLen * fontSize * 0.58 + 44);
  const extraRows = multiplierLegend ? 1 : 0;
  const boxH = (entries.length + extraRows) * rowHeight + paddingY * 2 + 16 + (multiplierLegend ? 6 : 0);

  const posMap: Record<Exclude<LegendPosition, 'hidden' | 'bottom-center'>, { x: number; y: number }> = {
    'top-right': { x: canvasW - boxW - 22, y: 18 },
    'top-left': { x: 22, y: 18 },
    'bottom-right': { x: canvasW - boxW - 22, y: canvasH - boxH - 18 },
    'bottom-left': { x: 22, y: canvasH - boxH - 18 },
  };

  const pos = posMap[style.legendPosition];
  const dragState = bindDragHandlers(pos.x, pos.y, boxW, boxH);

  return (
    <g
      id="layer-legend"
      transform={
        dragState.dx !== 0 || dragState.dy !== 0
          ? `translate(${dragState.dx.toFixed(1)}, ${dragState.dy.toFixed(1)})`
          : undefined
      }
      {...dragState.handlers}
    >
      <rect
        x={pos.x}
        y={pos.y}
        width={boxW}
        height={boxH}
        rx={6}
        ry={6}
        fill="#ffffff"
        fillOpacity={0.94}
        stroke={dragState.isDrag ? '#4f46e5' : '#cbd5e1'}
        strokeWidth={dragState.isDrag ? 1.5 : 1}
      />
      {canDrag && (hovered || dragState.isManual || dragState.isDrag) && (
        <rect
          data-export-ignore="true"
          x={pos.x - 2}
          y={pos.y - 2}
          width={boxW + 4}
          height={boxH + 4}
          rx={8}
          fill="none"
          stroke="#4f46e5"
          strokeWidth={1}
          strokeDasharray={dragState.isManual && !dragState.isDrag ? '3,2' : undefined}
        />
      )}
      <text
        x={pos.x + paddingX}
        y={pos.y + paddingY + 6}
        dominantBaseline="central"
        fontFamily={style.fontFamily}
        fontSize={Math.max(9, fontSize - 0.5)}
        fontWeight="bold"
        fill="#475569"
      >
        {t.legendHeader}
      </text>
      {entries.map((entry, idx) => {
        const st = style.mutationStyles[entry.type];
        const cy = pos.y + paddingY + 22 + idx * rowHeight;
        const cx = pos.x + paddingX + 7;
        return (
          <g key={entry.type}>
            <MutationSymbol
              shape={st.shape}
              cx={cx}
              cy={cy}
              size={Math.min(6, st.size)}
              color={st.color}
            />
            <text
              x={cx + 13}
              y={cy}
              dominantBaseline="central"
              fontFamily={style.fontFamily}
              fontSize={fontSize}
              fill="#1e293b"
            >
              {entry.label}
            </text>
          </g>
        );
      })}
      {multiplierLegend && (() => {
        const dividerY = pos.y + paddingY + 14 + entries.length * rowHeight;
        const cy = dividerY + 10 + rowHeight * 0.3;
        const cx = pos.x + paddingX + 7;
        return (
          <g key="__multiplier__">
            <line
              x1={pos.x + paddingX}
              y1={dividerY}
              x2={pos.x + boxW - paddingX}
              y2={dividerY}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
            <MutationSymbol
              shape={multiplierLegend.shape}
              cx={cx}
              cy={cy}
              size={6}
              color="#334155"
              isMultiplier={multiplierLegend.isMultiplier}
            />
            <text
              x={cx + 13}
              y={cy}
              dominantBaseline="central"
              fontFamily={style.fontFamily}
              fontSize={fontSize}
              fontWeight="bold"
              fill="#334155"
            >
              {multiplierLegend.label}
            </text>
          </g>
        );
      })()}
    </g>
  );
};
