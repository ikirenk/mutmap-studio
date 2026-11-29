import React, { useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { useT } from '../i18n/translations';
import {
  GeneStructure,
  LabelCoord,
  MutationRecord,
  StyleConfig,
  getEffectiveCanvasSize,
  normalizeLabelAngle,
} from '../types/schema';
import { ChartFootnotes, estimateFootnoteHeight } from './ChartFootnotes';
import { ChartLegend, computeLegendSafeInsets } from './ChartLegend';
import { applyLabelTruncation } from './labelFormat';
import {
  LabelSide,
  computeLeaderPolyline,
  computeMode1Layout,
  estimateLabelWidth,
} from './collision';
import { HoveredMutationInfo } from './ProteinDomainChart';
import {
  computeClusterOffsets,
  computeClusterStemPolyline,
  decomposeCountWithMultiplier,
  resolveClusterHorizontalPositions,
  resolveEffectiveMultiplier,
} from './stackCluster';
import { MutationSymbol } from './symbols';

export interface CdnaExonChartProps {
  svgRef: React.RefObject<SVGSVGElement>;
  gene: GeneStructure;
  mutations: MutationRecord[];
  style: StyleConfig;
  manualPositions: Record<string, LabelCoord>;
  manualAngles: Record<string, number>;
  manualClusterPositions: Record<string, LabelCoord>;
  manualLegendPosition: LabelCoord | null;
  selectedLabelId: string | null;
  onSelectLabel: (id: string | null, defaultAngle?: number) => void;
  onCommitLabelPosition: (id: string, coord: LabelCoord) => void;
  onCommitLabelAngle: (id: string, angle: number) => void;
  onResetLabelPosition: (id: string) => void;
  onCommitClusterPosition: (id: string, coord: LabelCoord) => void;
  onResetClusterPosition: (id: string) => void;
  onCommitLegendPosition: (coord: LabelCoord) => void;
  onResetLegendPosition: () => void;
  onHoverMutation?: (info: HoveredMutationInfo | null) => void;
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

function getContrastTextColor(hexColor: string): string {
  const c = d3.color(hexColor);
  if (!c) return '#0f172a';
  const rgb = c.rgb();
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance < 0.52 ? '#ffffff' : '#0f172a';
}

function formatMode2Label(
  m: MutationRecord,
  count: number,
  style: StyleConfig,
): string {
  const parts: string[] = [];
  if (style.mode2ShowCdnaChange && m.cDNA_change) {
    parts.push(m.cDNA_change);
  }
  if (style.mode2ShowProteinChange && m.protein_change) {
    parts.push(m.protein_change);
  }
  if (parts.length === 0) {
    parts.push(m.cDNA_change || m.protein_change || `#${m.position_bp ?? '?'}`);
  }
  if (style.mode2ShowCount) {
    parts.push(`(${count})`);
  }
  if (style.mode2ShowPhenotype && m.phenotype_or_type) {
    parts.push(`[${m.phenotype_or_type}]`);
  }
  return parts.join(' ');
}

export const CdnaExonChart: React.FC<CdnaExonChartProps> = ({
  svgRef,
  gene,
  mutations,
  style,
  manualPositions,
  manualAngles,
  manualClusterPositions,
  manualLegendPosition,
  selectedLabelId,
  onSelectLabel,
  onCommitLabelPosition,
  onCommitLabelAngle,
  onResetLabelPosition,
  onCommitClusterPosition,
  onResetClusterPosition,
  onCommitLegendPosition,
  onResetLegendPosition,
  onHoverMutation,
}) => {
  const { t } = useT();
  const [dragging, setDragging] = useState<{
    id: string;
    x: number;
    y: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    defaultAngle: number;
  } | null>(null);
  const [rotating, setRotating] = useState<{
    id: string;
    pivotX: number;
    pivotY: number;
    angle: number;
  } | null>(null);
  const [draggingCluster, setDraggingCluster] = useState<{
    id: string;
    x: number;
    y: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    defaultAngle: number;
  } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const dragMovedRef = useRef(false);
  const dragClusterMovedRef = useRef(false);

  const { width, height } = getEffectiveCanvasSize(style);

  const plottableMutations = useMemo(() => {
    const valid = mutations.filter((m) => {
      const bp = m.position_bp ?? (m.position_aa ? m.position_aa * 3 : null);
      return bp !== null && bp > 0;
    });
    return [...valid].sort((a, b) => {
      const abp = a.position_bp ?? (a.position_aa ?? 1) * 3;
      const bbp = b.position_bp ?? (b.position_aa ?? 1) * 3;
      return abp - bbp;
    });
  }, [mutations]);

  const multiplierLegendPreview = useMemo(() => {
    const units = new Set<number>();
    for (const m of plottableMutations) {
      const count =
        style.countMetric === 'family_count'
          ? m.patient_or_allele_count.family_count
          : m.patient_or_allele_count.allele_count;
      const eff = resolveEffectiveMultiplier(
        style.mode2UseMultiplierSymbol,
        style.mode2MultiplierUnit,
        m.mode2_multiplier_unit,
      );
      if (eff.enabled && count >= eff.unit) {
        units.add(eff.unit);
      }
    }
    if (!style.mode2UseMultiplierSymbol && units.size === 0) return undefined;
    const sorted = units.size > 0 ? Array.from(units).sort((a, b) => a - b) : [style.mode2MultiplierUnit];
    return t.multiplierLegendLabel(sorted);
  }, [plottableMutations, style, t]);

  const legendInsets = useMemo(
    () =>
      computeLegendSafeInsets(
        style,
        plottableMutations,
        manualLegendPosition,
        multiplierLegendPreview,
      ),
    [style, plottableMutations, manualLegendPosition, multiplierLegendPreview],
  );

  const marginLeft = 64 + style.paddingLeft + style.canvasExpandLeft + legendInsets.left;
  const marginRight = 64 + style.paddingRight + style.canvasExpandRight + legendInsets.right;
  const titleOffset =
    (style.showTitle ? 62 : 22) + style.paddingTop + legendInsets.top;

  const { displayById, footnotes } = useMemo(
    () =>
      applyLabelTruncation(
        plottableMutations.map((m) => {
          const cnt =
            style.countMetric === 'family_count'
              ? m.patient_or_allele_count.family_count
              : m.patient_or_allele_count.allele_count;
          return {
            id: m.id,
            fullText: formatMode2Label(m, cnt, style),
          };
        }),
        {
          enabled: style.truncateLongLabels,
          maxLength: style.maxLabelLength,
        },
      ),
    [plottableMutations, style],
  );

  const visibleFootnotes =
    style.mode2ShowLabels && style.showTruncatedFootnote ? footnotes : [];
  const footnoteHeight = estimateFootnoteHeight(
    visibleFootnotes,
    width,
    8.5,
    marginLeft,
    marginRight,
  );

  const hasLegendBottom =
    style.legendPosition === 'bottom-center' ||
    style.legendPosition === 'bottom-left' ||
    style.legendPosition === 'bottom-right';
  const bottomReserve =
    (hasLegendBottom ? 72 : 34) +
    style.paddingBottom +
    legendInsets.bottom +
    footnoteHeight;
  const domainTrackHeight = style.mode2ShowDomainsBelow ? 42 : 0;

  const exonBarHeight = style.mode2BarHeight;

  const labelFontFamily =
    style.mode2LabelFontFamily === 'inherit'
      ? style.fontFamily
      : style.mode2LabelFontFamily;
  const labelFontSize = style.mode2LabelFontSize;
  const labelFontWeight = style.mode2LabelFontWeight;
  const labelColor = style.mode2LabelColor;
  const labelAngle = style.mode2LabelAngle;

  const xScale = useMemo(
    () =>
      d3
        .scaleLinear()
        .domain([1, Math.max(1, gene.cdnaLengthBp)])
        .range([marginLeft, width - marginRight])
        .clamp(true),
    [gene.cdnaLengthBp, width, marginLeft, marginRight],
  );

  const sideById = useMemo(() => {
    const map = new Map<string, LabelSide>();
    const topPheno = style.mode2TopPhenotype.trim().toLowerCase();

    plottableMutations.forEach((m, index) => {
      if (m.side_override === 'top' || m.side_override === 'bottom') {
        map.set(m.id, m.side_override);
        return;
      }
      const count =
        style.countMetric === 'family_count'
          ? m.patient_or_allele_count.family_count
          : m.patient_or_allele_count.allele_count;

      switch (style.mode2SplitBy) {
        case 'top-only':
          map.set(m.id, 'top');
          break;
        case 'frequency':
          map.set(m.id, count >= style.mode2SplitMinCount ? 'top' : 'bottom');
          break;
        case 'phenotype': {
          const ph = m.phenotype_or_type.trim().toLowerCase();
          map.set(m.id, ph === topPheno ? 'top' : 'bottom');
          break;
        }
        case 'mutation-type':
          map.set(m.id, m.mutation_type === 'Missense' ? 'top' : 'bottom');
          break;
        case 'alternating':
          map.set(m.id, index % 2 === 0 ? 'top' : 'bottom');
          break;
      }
    });
    return map;
  }, [
    plottableMutations,
    style.mode2SplitBy,
    style.mode2SplitMinCount,
    style.mode2TopPhenotype,
    style.countMetric,
  ]);

  const hasBottomClusters = useMemo(
    () => plottableMutations.some((m) => sideById.get(m.id) === 'bottom'),
    [plottableMutations, sideById],
  );

  const hasDomainsBelow = style.mode2ShowDomainsBelow && gene.domains.length > 0;
  const domTopY = hasBottomClusters
    ? height - bottomReserve - 20
    : height - bottomReserve - domainTrackHeight - 28 + 42;
  const rulerY = hasBottomClusters
    ? hasDomainsBelow
      ? domTopY - 24
      : height - bottomReserve - 16
    : height - bottomReserve - domainTrackHeight - 28 + 18;
  const trackBottomLimit = hasBottomClusters ? rulerY - 12 : height - bottomReserve;

  const baseRulerOrLimitY = hasBottomClusters
    ? hasDomainsBelow
      ? style.height - bottomReserve - 20 - 24 - 12
      : style.height - bottomReserve - 16 - 12
    : style.height - bottomReserve;

  const exonBarTopY = hasBottomClusters
    ? Math.round(
        titleOffset +
          (baseRulerOrLimitY - titleOffset) * 0.5 -
          exonBarHeight / 2,
      ) + style.canvasExpandTop
    : height - style.canvasExpandBottom - bottomReserve - domainTrackHeight - 28 - exonBarHeight;
  const exonBarBottomY = exonBarTopY + exonBarHeight;

  // Compute stacked symbol clusters, auto-scale per side if needed, and resolve non-overlapping auto clusterX centers
  const autoClusters = useMemo(() => {
    if (plottableMutations.length === 0) return [];

    const availableTrackWidth = Math.max(120, width - marginRight - marginLeft + 20);
    const minClusterGap = 10;

    const buildLayouts = (topScale: number, bottomScale: number) =>
      plottableMutations.map((m) => {
        const side = sideById.get(m.id) ?? 'top';
        const scaleFactor = side === 'top' ? topScale : bottomScale;
        const bp = m.position_bp ?? (m.position_aa ?? 1) * 3;
        const anchorX = Math.max(
          marginLeft,
          Math.min(width - marginRight, xScale(bp)),
        );
        const count =
          style.countMetric === 'family_count'
            ? m.patient_or_allele_count.family_count
            : m.patient_or_allele_count.allele_count;

        const symStyle = style.mutationStyles[m.mutation_type];
        const baseSymSize = Math.min(5.5, symStyle.size * 0.85);
        const symSize = Math.max(2.6, baseSymSize * scaleFactor);
        const effMult = resolveEffectiveMultiplier(
          style.mode2UseMultiplierSymbol,
          style.mode2MultiplierUnit,
          m.mode2_multiplier_unit,
        );
        const decomp = decomposeCountWithMultiplier(
          Math.max(1, count),
          effMult.unit,
          effMult.enabled,
        );
        const symbolCount = Math.max(1, decomp.totalSymbols);
        const layout = computeClusterOffsets(symbolCount, {
          symbolSize: symSize,
          gap: style.mode2SymbolGap * Math.max(0.75, scaleFactor),
          threshold: style.mode2ClusterThreshold,
          maxWidth: style.mode2MaxClusterWidth,
          direction: side === 'top' ? 'up' : 'down',
        });

        return {
          m,
          side,
          count,
          multiCount: decomp.multiCount,
          effectiveMultiplierUnit: effMult.enabled ? effMult.unit : 1,
          anchorX,
          symStyle,
          symSize,
          layout,
        };
      });

    let prelim = buildLayouts(1, 1);
    const calcRatio = (side: LabelSide) => {
      const items = prelim.filter((p) => p.side === side);
      if (items.length <= 1) return 1;
      const footprint =
        items.reduce((sum, p) => sum + p.layout.maxHalfWidth * 2, 0) +
        (items.length - 1) * minClusterGap;
      return footprint > availableTrackWidth
        ? Math.max(0.5, (availableTrackWidth * 0.96) / footprint)
        : 1;
    };

    const topRatio = calcRatio('top');
    const bottomRatio = calcRatio('bottom');
    if (topRatio < 1 || bottomRatio < 1) {
      prelim = buildLayouts(topRatio, bottomRatio);
    }

    const resolveForSide = (side: LabelSide) => {
      const items = prelim.filter((p) => p.side === side);
      return resolveClusterHorizontalPositions(
        items.map((p) => ({
          id: p.m.id,
          anchorX: p.anchorX,
          halfWidth: p.layout.maxHalfWidth,
        })),
        {
          minX: marginLeft - 10,
          maxX: width - marginRight + 10,
          gap: minClusterGap,
        },
      );
    };

    const topXMap = resolveForSide('top');
    const bottomXMap = resolveForSide('bottom');

    const getMaxShift = (side: LabelSide, xMap: Map<string, number>) =>
      prelim
        .filter((p) => p.side === side)
        .reduce((mx, p) => {
          const cx = xMap.get(p.m.id) ?? p.anchorX;
          return Math.max(mx, Math.abs(cx - p.anchorX));
        }, 0);

    const maxTopShift = getMaxShift('top', topXMap);
    const maxBottomShift = getMaxShift('bottom', bottomXMap);
    const topBaseOffset =
      maxTopShift < 2 ? 20 : Math.min(56, Math.round(26 + maxTopShift * 0.45));
    const bottomBaseOffset =
      maxBottomShift < 2 ? 20 : Math.min(56, Math.round(26 + maxBottomShift * 0.45));

    return prelim.map((p) => {
      const xMap = p.side === 'top' ? topXMap : bottomXMap;
      const autoClusterX = xMap.get(p.m.id) ?? p.anchorX;
      const autoBaseY =
        p.side === 'top'
          ? exonBarTopY - topBaseOffset
          : exonBarBottomY + bottomBaseOffset;
      const labelText = displayById.get(p.m.id) ?? formatMode2Label(p.m, p.count, style);

      return {
        mutation: p.m,
        side: p.side,
        count: p.count,
        multiCount: p.multiCount,
        effectiveMultiplierUnit: p.effectiveMultiplierUnit,
        anchorX: p.anchorX,
        autoClusterX,
        autoBaseY,
        symStyle: p.symStyle,
        symSize: p.symSize,
        layout: p.layout,
        labelText,
      };
    });
  }, [plottableMutations, displayById, sideById, xScale, style, exonBarTopY, exonBarBottomY, width, marginLeft, marginRight]);

  // Apply manual / live-dragging overrides for each symbol cluster
  const clusters = useMemo(
    () =>
      autoClusters.map((c) => {
        const id = c.mutation.id;
        const manualC = manualClusterPositions[id];
        const isClusterDrag = draggingCluster?.id === id;
        const clusterX = isClusterDrag
          ? draggingCluster.x
          : (manualC?.x ?? c.autoClusterX);
        const baseY = isClusterDrag
          ? draggingCluster.y
          : (manualC?.y ?? c.autoBaseY);
        const clusterStemEdgeY =
          c.side === 'top'
            ? baseY + c.symSize * 1.25 + 1.5
            : baseY - c.symSize * 1.25 - 1.5;
        const outerEdgeY =
          c.side === 'top'
            ? baseY - (c.layout.totalHeight - c.symSize)
            : baseY + (c.layout.totalHeight - c.symSize);

        return {
          ...c,
          clusterX,
          baseY,
          clusterStemEdgeY,
          outerEdgeY,
          isClusterManual: Boolean(manualC),
          isClusterDrag,
        };
      }),
    [autoClusters, manualClusterPositions, draggingCluster],
  );

  // Auto-position cluster labels cleanly when leader-lines mode is active
  const labelLayoutMap = useMemo(() => {
    if (
      !style.mode2ShowLabels ||
      style.mode2LabelPlacement !== 'leader-lines' ||
      clusters.length === 0
    ) {
      return new Map();
    }
    const topClusters = clusters.filter((c) => c.side === 'top');
    const bottomClusters = clusters.filter((c) => c.side === 'bottom');
    const minTopOuter =
      topClusters.length > 0
        ? Math.min(...topClusters.map((c) => c.outerEdgeY))
        : exonBarTopY;
    const maxBottomOuter =
      bottomClusters.length > 0
        ? Math.max(...bottomClusters.map((c) => c.outerEdgeY))
        : exonBarBottomY;

    const effectiveBarTopY = Math.max(titleOffset + 44, minTopOuter + 12);
    const effectiveBarBottomY = Math.min(trackBottomLimit - 44, maxBottomOuter - 12);

    return computeMode1Layout(
      clusters.map((c) => ({
        id: c.mutation.id,
        anchorX: c.clusterX,
        side: c.side,
        text: c.labelText,
      })),
      {
        minX: marginLeft - 14,
        maxX: width - marginRight + 14,
        barTopY: effectiveBarTopY,
        barBottomY: effectiveBarBottomY,
        fontSize: labelFontSize,
        symbolSize: 4,
        layoutMode:
          labelAngle === -90
            ? 'vertical-90'
            : labelAngle === -45
              ? 'angled-45'
              : 'horizontal-tiered',
        topBoundaryY: titleOffset + 10,
        bottomBoundaryY: trackBottomLimit - 6,
      },
    );
  }, [
    clusters,
    style.mode2ShowLabels,
    style.mode2LabelPlacement,
    labelFontSize,
    labelAngle,
    titleOffset,
    exonBarTopY,
    exonBarBottomY,
    trackBottomLimit,
    width,
    marginLeft,
    marginRight,
  ]);

  const bpTicks = useMemo(() => {
    const len = Math.max(1, gene.cdnaLengthBp);
    const raw = xScale.ticks(8).filter((t) => t > 1 && t < len);
    return Array.from(new Set([1, ...raw, len])).sort((a, b) => a - b);
  }, [gene.cdnaLengthBp, xScale]);

  const handleLabelPointerDown = (
    e: React.PointerEvent<SVGGElement>,
    id: string,
    currentX: number,
    currentY: number,
    defaultAngle: number,
  ) => {
    if (e.button !== 0 || !svgRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
    dragMovedRef.current = false;
    setDragging({
      id,
      x: currentX,
      y: currentY,
      startX: currentX,
      startY: currentY,
      offsetX: currentX - ptr.x,
      offsetY: currentY - ptr.y,
      defaultAngle,
    });
  };

  const handleLabelPointerMove = (e: React.PointerEvent<SVGGElement>, id: string) => {
    if (!dragging || dragging.id !== id || !svgRef.current) return;
    const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
    const nextX = Math.max(20, Math.min(width - 20, ptr.x + dragging.offsetX));
    const nextY = Math.max(20, Math.min(height - 20, ptr.y + dragging.offsetY));
    if (
      !dragMovedRef.current &&
      Math.hypot(nextX - dragging.startX, nextY - dragging.startY) < 2.5
    ) {
      return;
    }
    dragMovedRef.current = true;
    setDragging((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));
  };

  const handleLabelPointerUp = (e: React.PointerEvent<SVGGElement>, id: string) => {
    if (!dragging || dragging.id !== id) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (dragMovedRef.current) {
      onCommitLabelPosition(id, {
        x: Math.round(dragging.x * 10) / 10,
        y: Math.round(dragging.y * 10) / 10,
      });
    } else {
      onSelectLabel(id, dragging.defaultAngle);
    }
    setDragging(null);
  };

  const handleRotatePointerDown = (
    e: React.PointerEvent<SVGCircleElement>,
    id: string,
    pivotX: number,
    pivotY: number,
    currentAngle: number,
  ) => {
    if (e.button !== 0 || !svgRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setRotating({ id, pivotX, pivotY, angle: currentAngle });
  };

  const handleRotatePointerMove = (
    e: React.PointerEvent<SVGCircleElement>,
    id: string,
  ) => {
    if (!rotating || rotating.id !== id || !svgRef.current) return;
    e.stopPropagation();
    const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
    const rawDeg =
      Math.atan2(ptr.y - rotating.pivotY, ptr.x - rotating.pivotX) * (180 / Math.PI);
    const snapped = e.shiftKey ? Math.round(rawDeg / 15) * 15 : rawDeg;
    const nextAngle = normalizeLabelAngle(snapped);
    setRotating((prev) => (prev ? { ...prev, angle: nextAngle } : null));
  };

  const handleRotatePointerUp = (
    e: React.PointerEvent<SVGCircleElement>,
    id: string,
  ) => {
    if (!rotating || rotating.id !== id) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onCommitLabelAngle(id, rotating.angle);
    setRotating(null);
  };

  const handleClusterPointerDown = (
    e: React.PointerEvent<SVGGElement>,
    id: string,
    currentX: number,
    currentY: number,
    defaultAngle: number,
  ) => {
    if (e.button !== 0 || !svgRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
    dragClusterMovedRef.current = false;
    setDraggingCluster({
      id,
      x: currentX,
      y: currentY,
      startX: currentX,
      startY: currentY,
      offsetX: currentX - ptr.x,
      offsetY: currentY - ptr.y,
      defaultAngle,
    });
  };

  const handleClusterPointerMove = (e: React.PointerEvent<SVGGElement>, id: string) => {
    if (!draggingCluster || draggingCluster.id !== id || !svgRef.current) return;
    const ptr = clientToSvgPoint(svgRef.current, e.clientX, e.clientY);
    const side = sideById.get(id) ?? 'top';
    const nextX = Math.max(20, Math.min(width - 20, ptr.x + draggingCluster.offsetX));
    const minY = side === 'top' ? titleOffset + 20 : exonBarBottomY + 14;
    const maxY = side === 'top' ? exonBarTopY - 14 : trackBottomLimit - 14;
    const nextY = Math.max(minY, Math.min(maxY, ptr.y + draggingCluster.offsetY));
    if (
      !dragClusterMovedRef.current &&
      Math.hypot(nextX - draggingCluster.startX, nextY - draggingCluster.startY) < 2.5
    ) {
      return;
    }
    dragClusterMovedRef.current = true;
    setDraggingCluster((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));
  };

  const handleClusterPointerUp = (e: React.PointerEvent<SVGGElement>, id: string) => {
    if (!draggingCluster || draggingCluster.id !== id) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (dragClusterMovedRef.current) {
      onCommitClusterPosition(id, {
        x: Math.round(draggingCluster.x * 10) / 10,
        y: Math.round(draggingCluster.y * 10) / 10,
      });
    } else {
      onSelectLabel(id, draggingCluster.defaultAngle);
    }
    setDraggingCluster(null);
  };

  const resolveLabelCoord = (c: (typeof clusters)[number]) => {
    const id = c.mutation.id;
    const manual = manualPositions[id];
    const isDrag = dragging?.id === id;

    let autoX = c.clusterX;
    let autoY =
      c.side === 'top'
        ? c.outerEdgeY - style.mode2LabelOffsetY
        : c.outerEdgeY + style.mode2LabelOffsetY;
    let boxHeight = Math.max(labelFontSize * 1.45, 14);

    if (style.mode2LabelPlacement === 'leader-lines') {
      const auto = labelLayoutMap.get(id);
      if (auto) {
        autoX = auto.labelX;
        autoY = auto.labelY;
        boxHeight = auto.boxHeight;
      }
    }

    const lx = isDrag ? dragging.x : (manual?.x ?? autoX);
    const ly = isDrag ? dragging.y : (manual?.y ?? autoY);
    return { lx, ly, isManual: Boolean(manual), isDrag, boxHeight };
  };

  const trackStartX = xScale(1);
  const trackEndX = xScale(gene.cdnaLengthBp);

  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fontFamily={style.fontFamily}
      style={{ userSelect: 'none', display: 'block' }}
      onPointerDown={() => onSelectLabel(null)}
    >
      {/* Backdrop */}
      <g id="layer-backdrop">
        <rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill={style.backgroundColor === 'transparent' ? 'none' : style.backgroundColor}
        />
      </g>

      {/* Title */}
      {style.showTitle && (
        <g id="layer-title">
          <text
            x={64 + style.paddingLeft}
            y={30 + style.paddingTop}
            fontFamily={style.fontFamily}
            fontSize={style.titleFontSize}
            fontWeight="bold"
            fill="#0f172a"
          >
            {style.title || `${gene.geneSymbol} cDNA / Ekzon Frekans Haritası`}
          </text>
          <text
            x={64 + style.paddingLeft}
            y={48 + style.paddingTop}
            fontFamily={style.fontFamily}
            fontSize={Math.max(10, style.titleFontSize - 6)}
            fill="#475569"
          >
            {t.mode2Subtitle(
              style.subtitle,
              style.countMetric,
              style.mode2ClusterThreshold,
            )}
          </text>
        </g>
      )}

      {/* cDNA Exon Blocks */}
      <g id="layer-exons">
        <rect
          x={trackStartX}
          y={exonBarTopY}
          width={Math.max(10, trackEndX - trackStartX)}
          height={exonBarHeight}
          fill="#f1f5f9"
          stroke="#64748b"
          strokeWidth={1}
        />
        {gene.exons.map((ex, idx) => {
          const rawX1 = xScale(Math.max(1, ex.startBp));
          const rawX2 = xScale(Math.min(gene.cdnaLengthBp, ex.endBp));
          const gap = idx > 0 ? style.mode2ExonGap / 2 : 0;
          const x1 = rawX1 + gap;
          const w = Math.max(2, rawX2 - rawX1 - style.mode2ExonGap);
          const fitsInside = w >= ex.name.length * (style.domainFontSize * 0.62) + 4;

          return (
            <g key={ex.id}>
              <rect
                x={x1}
                y={exonBarTopY}
                width={w}
                height={exonBarHeight}
                fill={ex.color}
                stroke="#334155"
                strokeWidth={0.9}
              />
              {fitsInside && (
                <text
                  x={x1 + w / 2}
                  y={exonBarTopY + exonBarHeight / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily={style.fontFamily}
                  fontSize={style.domainFontSize}
                  fontWeight="bold"
                  fill={getContrastTextColor(ex.color)}
                >
                  {ex.name}
                </text>
              )}
              {!fitsInside && (
                <text
                  x={x1 + w / 2}
                  y={exonBarBottomY + 11}
                  textAnchor="middle"
                  fontFamily={style.fontFamily}
                  fontSize={Math.max(7.5, style.domainFontSize - 2)}
                  fill="#334155"
                >
                  {ex.name}
                </text>
              )}
            </g>
          );
        })}
      </g>

      {/* bp Ruler */}
      <g id="layer-axis">
        <line
          x1={trackStartX}
          y1={rulerY}
          x2={trackEndX}
          y2={rulerY}
          stroke="#94a3b8"
          strokeWidth={0.9}
        />
        {bpTicks.map((tick) => {
          const tx = xScale(tick);
          return (
            <g key={tick}>
              <line
                x1={tx}
                y1={rulerY - 3}
                x2={tx}
                y2={rulerY + 3}
                stroke="#64748b"
                strokeWidth={0.9}
              />
              <text
                x={tx}
                y={rulerY + 12}
                textAnchor="middle"
                fontFamily={style.fontFamily}
                fontSize={Math.max(8, style.axisFontSize - 1)}
                fill="#475569"
              >
                {tick}
              </text>
            </g>
          );
        })}
        <text
          x={trackEndX + 26}
          y={rulerY + 12}
          textAnchor="start"
          fontFamily={style.fontFamily}
          fontSize={Math.max(8, style.axisFontSize - 1)}
          fill="#475569"
        >
          bp
        </text>
      </g>

      {/* Optional Protein Domains Below Exons */}
      {hasDomainsBelow && (
        <g id="layer-domains-below">
          {(() => {
            const domH = 18;
            return (
              <>
                <text
                  x={trackStartX - 8}
                  y={domTopY + domH / 2}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontFamily={style.fontFamily}
                  fontSize={Math.max(8, style.axisFontSize - 1.5)}
                  fill="#64748b"
                >
                  Domain
                </text>
                {gene.domains.map((dom) => {
                  const bpStart = Math.max(1, (dom.start - 1) * 3 + 1);
                  const bpEnd = Math.min(gene.cdnaLengthBp, dom.end * 3);
                  const x1 = xScale(bpStart);
                  const x2 = xScale(bpEnd);
                  const w = Math.max(2, x2 - x1);
                  const label = dom.shortName?.trim() || dom.name;
                  const fits = w >= label.length * (style.domainFontSize * 0.55) + 4;
                  return (
                    <g key={`below-${dom.id}`}>
                      <rect
                        x={x1}
                        y={domTopY}
                        width={w}
                        height={domH}
                        rx={2}
                        fill={dom.color}
                        fillOpacity={0.85}
                        stroke="#475569"
                        strokeWidth={0.6}
                      />
                      {fits && (
                        <text
                          x={x1 + w / 2}
                          y={domTopY + domH / 2}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontFamily={style.fontFamily}
                          fontSize={Math.max(7.5, style.domainFontSize - 1)}
                          fontWeight="bold"
                          fill={getContrastTextColor(dom.color)}
                        >
                          {label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </>
            );
          })()}
        </g>
      )}

      {/* Angled non-crossing stems connecting exact exon bp anchor to cluster base */}
      <g id="layer-stems">
        {clusters.map((c) => {
          const isHover = hoveredId === c.mutation.id;
          const barEdgeY = c.side === 'top' ? exonBarTopY : exonBarBottomY;
          const stemPoints = computeClusterStemPolyline(
            c.anchorX,
            barEdgeY,
            c.clusterX,
            c.clusterStemEdgeY,
          );
          return (
            <g key={`stem-${c.mutation.id}`}>
              <polyline
                points={stemPoints}
                fill="none"
                stroke={isHover || c.isClusterDrag ? c.symStyle.color : style.mode2StemColor}
                strokeWidth={
                  isHover || c.isClusterDrag ? style.mode2StemWidth + 0.75 : style.mode2StemWidth
                }
                strokeLinejoin="round"
              />
              <circle
                cx={c.anchorX}
                cy={barEdgeY}
                r={isHover || c.isClusterDrag ? 3 : 2}
                fill={c.symStyle.color}
              />
            </g>
          );
        })}
      </g>

      {/* Draggable Stacked / Clustered Mutation Symbols */}
      <g id="layer-stacks">
        {clusters.map((c) => {
          const id = c.mutation.id;
          const isHover = hoveredId === id;
          const isSelected = selectedLabelId === id;
          const clusterDefaultAngle = c.side === 'top' ? labelAngle : -labelAngle;
          const hitRectY =
            c.side === 'top'
              ? c.outerEdgeY - c.symSize - 4
              : c.baseY - c.symSize * 1.35 - 4;
          return (
            <g
              key={`stack-${id}`}
              style={{ cursor: c.isClusterDrag ? 'grabbing' : 'grab' }}
              onPointerDown={(e) =>
                handleClusterPointerDown(
                  e,
                  id,
                  c.clusterX,
                  c.baseY,
                  clusterDefaultAngle,
                )
              }
              onPointerMove={(e) => handleClusterPointerMove(e, id)}
              onPointerUp={(e) => handleClusterPointerUp(e, id)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelectLabel(id, clusterDefaultAngle);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onResetClusterPosition(id);
              }}
              onMouseEnter={(e) => {
                setHoveredId(id);
                onHoverMutation?.({
                  mutation: c.mutation,
                  clientX: e.clientX,
                  clientY: e.clientY,
                });
              }}
              onMouseMove={(e) => {
                onHoverMutation?.({
                  mutation: c.mutation,
                  clientX: e.clientX,
                  clientY: e.clientY,
                });
              }}
              onMouseLeave={() => {
                setHoveredId(null);
                onHoverMutation?.(null);
              }}
            >
              {/* Invisible grab area for dragging the entire symbol pyramid/column */}
              <rect
                data-export-ignore="true"
                x={c.clusterX - c.layout.maxHalfWidth - 4}
                y={hitRectY}
                width={c.layout.maxHalfWidth * 2 + 8}
                height={c.layout.totalHeight + 8}
                rx={5}
                fill={
                  isSelected
                    ? 'rgba(79, 70, 229, 0.1)'
                    : isHover || c.isClusterDrag
                      ? 'rgba(99, 102, 241, 0.08)'
                      : 'transparent'
                }
                stroke={
                  isSelected || c.isClusterDrag
                    ? '#4f46e5'
                    : c.isClusterManual
                      ? 'rgba(79, 70, 229, 0.4)'
                      : isHover
                        ? '#94a3b8'
                        : 'none'
                }
                strokeWidth={isSelected ? 1.3 : 1}
                strokeDasharray={c.isClusterManual && !c.isClusterDrag && !isSelected ? '3,2' : undefined}
              />
              {c.layout.points.map((pt, idx) => {
                const isMultiplier = idx < c.multiCount;
                const basePtSize = isMultiplier ? c.symSize * 1.05 : c.symSize;
                return (
                  <MutationSymbol
                    key={idx}
                    shape={c.symStyle.shape}
                    cx={c.clusterX + pt.dx}
                    cy={c.baseY + pt.dy}
                    size={isHover || c.isClusterDrag ? basePtSize * 1.12 : basePtSize}
                    color={c.symStyle.color}
                    strokeWidth={1.3}
                    isMultiplier={isMultiplier}
                    rotation={
                      c.symStyle.shape === 'arrow-short' && c.side === 'bottom'
                        ? 180
                        : undefined
                    }
                  />
                );
              })}
            </g>
          );
        })}
      </g>

      {/* Leader Lines for Cluster Labels (only in leader-lines mode) */}
      {style.mode2ShowLabels && style.mode2LabelPlacement === 'leader-lines' && (
        <g id="layer-leaders">
          {clusters.map((c) => {
            const { lx, ly, boxHeight } = resolveLabelCoord(c);
            const isHover = hoveredId === c.mutation.id;
            const leaderBarTop = c.side === 'top' ? c.outerEdgeY - 4 : c.baseY;
            const leaderBarBottom = c.side === 'top' ? c.baseY : c.outerEdgeY + 4;
            const points = computeLeaderPolyline(
              c.clusterX,
              leaderBarTop,
              leaderBarBottom,
              lx,
              ly,
              boxHeight,
            );
            return (
              <polyline
                key={`leader-${c.mutation.id}`}
                points={points}
                fill="none"
                stroke={isHover ? c.symStyle.color : '#94a3b8'}
                strokeWidth={isHover ? 1.5 : 0.85}
                strokeDasharray={style.mode2LeaderDashed ? '2,2' : undefined}
              />
            );
          })}
        </g>
      )}

      {/* Draggable Cluster Labels */}
      {style.mode2ShowLabels && (
        <g id="layer-labels">
          {clusters.map((c) => {
            const id = c.mutation.id;
            const { lx, ly, isManual, isDrag, boxHeight } = resolveLabelCoord(c);
            const isHover = hoveredId === id;
            const estW = estimateLabelWidth(c.labelText, labelFontSize, 0);
            const defaultAngle = c.side === 'top' ? labelAngle : -labelAngle;
            const manualAngle = manualAngles[id];
            const liveAngle = rotating?.id === id ? rotating.angle : undefined;
            const effectiveAngle = liveAngle ?? manualAngle ?? defaultAngle;
            const isRotated = Math.abs(effectiveAngle) > 0.1;
            const hasCustomOverride = isManual || manualAngle !== undefined;
            const isSelected = selectedLabelId === id;
            const hitX = isRotated ? -4 : -estW / 2;
            const hitWidth = estW + (isRotated ? 8 : 0);
            const handleX = (isRotated ? estW + 4 : estW / 2) + 16;

            return (
              <g
                key={`clabel-${id}`}
                transform={`translate(${lx.toFixed(1)}, ${ly.toFixed(1)})${
                  isRotated ? ` rotate(${effectiveAngle})` : ''
                }`}
                style={{ cursor: isDrag ? 'grabbing' : 'grab' }}
                onPointerDown={(e) =>
                  handleLabelPointerDown(e, id, lx, ly, defaultAngle)
                }
                onPointerMove={(e) => handleLabelPointerMove(e, id)}
                onPointerUp={(e) => handleLabelPointerUp(e, id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectLabel(id, defaultAngle);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onResetLabelPosition(id);
                }}
                onMouseEnter={(e) => {
                  setHoveredId(id);
                  onHoverMutation?.({
                    mutation: c.mutation,
                    clientX: e.clientX,
                    clientY: e.clientY,
                  });
                }}
                onMouseLeave={() => {
                  setHoveredId(null);
                  onHoverMutation?.(null);
                }}
              >
                <rect
                  data-export-ignore="true"
                  x={hitX}
                  y={-boxHeight / 2 - 1}
                  width={hitWidth}
                  height={boxHeight + 2}
                  rx={3}
                  fill={
                    isSelected
                      ? 'rgba(79, 70, 229, 0.12)'
                      : isHover || isDrag
                        ? 'rgba(99,102,241,0.08)'
                        : 'transparent'
                  }
                  stroke={
                    isSelected || isDrag
                      ? '#4f46e5'
                      : hasCustomOverride
                        ? 'rgba(79,70,229,0.4)'
                        : isHover
                          ? '#94a3b8'
                          : 'none'
                  }
                  strokeWidth={isSelected ? 1.4 : 1}
                  strokeDasharray={hasCustomOverride && !isDrag && !isSelected ? '3,2' : undefined}
                />
                <text
                  x={0}
                  y={0}
                  textAnchor={isRotated ? 'start' : 'middle'}
                  dominantBaseline="central"
                  fontFamily={labelFontFamily}
                  fontSize={labelFontSize}
                  fontWeight={isHover ? 'bold' : labelFontWeight}
                  fill={labelColor}
                >
                  {c.labelText}
                </text>

                {isSelected && (
                  <g data-export-ignore="true">
                    <line
                      x1={hitX + hitWidth}
                      y1={0}
                      x2={handleX}
                      y2={0}
                      stroke="#4f46e5"
                      strokeWidth={1.2}
                      strokeDasharray="2,2"
                    />
                    <circle
                      cx={handleX}
                      cy={0}
                      r={5.5}
                      fill="#4f46e5"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      pointerEvents="all"
                      style={{ cursor: rotating?.id === id ? 'grabbing' : 'grab' }}
                      onPointerDown={(e) =>
                        handleRotatePointerDown(e, id, lx, ly, effectiveAngle)
                      }
                      onPointerMove={(e) => handleRotatePointerMove(e, id)}
                      onPointerUp={(e) => handleRotatePointerUp(e, id)}
                      onDoubleClick={(e) => e.stopPropagation()}
                    />
                    <circle cx={handleX} cy={0} r={1.8} fill="#ffffff" pointerEvents="none" />
                  </g>
                )}
              </g>
            );
          })}
        </g>
      )}

      {/* Footnotes for truncated long mutation names */}
      <ChartFootnotes
        footnotes={visibleFootnotes}
        width={width}
        bottomY={height - 8 - style.paddingBottom}
        fontFamily={style.fontFamily}
        marginLeft={marginLeft}
        marginRight={marginRight}
      />

      {/* Legend */}
      <ChartLegend
        svgRef={svgRef}
        style={style}
        mutations={plottableMutations}
        manualPosition={manualLegendPosition}
        onCommitPosition={onCommitLegendPosition}
        onResetPosition={onResetLegendPosition}
        multiplierLegend={(() => {
          const activeUnits = Array.from(
            new Set(
              clusters
                .filter((c) => c.multiCount > 0)
                .map((c) => c.effectiveMultiplierUnit),
            ),
          ).sort((a, b) => a - b);
          if (!style.mode2UseMultiplierSymbol && activeUnits.length === 0) {
            return undefined;
          }
          const units = activeUnits.length > 0 ? activeUnits : [style.mode2MultiplierUnit];
          return {
            shape: 'circle-filled',
            unit: units[0],
            isMultiplier: true,
            label: t.multiplierLegendLabel(units),
          };
        })()}
      />
    </svg>
  );
};
