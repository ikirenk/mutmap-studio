import React, { useEffect, useRef, useState } from 'react';
import {
  Dna,
  GitCommitHorizontal,
  Info,
  RotateCcw,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useT } from '../i18n/translations';
import { getFilteredMutations, useProjectStore } from '../store/useProjectStore';
import { getEffectiveCanvasSize } from '../types/schema';
import { CdnaExonChart } from '../visualization/CdnaExonChart';
import {
  HoveredMutationInfo,
  ProteinDomainChart,
} from '../visualization/ProteinDomainChart';

export interface ChartWorkspaceProps {
  svgRef: React.RefObject<SVGSVGElement>;
}

export const ChartWorkspace: React.FC<ChartWorkspaceProps> = ({ svgRef }) => {
  const { t } = useT();
  const gene = useProjectStore((s) => s.geneStructure);
  const mutations = useProjectStore((s) => s.mutations);
  const activeMode = useProjectStore((s) => s.activeMode);
  const setActiveMode = useProjectStore((s) => s.setActiveMode);
  const style = useProjectStore((s) => s.style);
  const filter = useProjectStore((s) => s.filter);
  const manualLabelPositions = useProjectStore((s) => s.manualLabelPositions);
  const setManualLabelPosition = useProjectStore((s) => s.setManualLabelPosition);
  const resetManualLabelPosition = useProjectStore((s) => s.resetManualLabelPosition);
  const setManualLabelAngle = useProjectStore((s) => s.setManualLabelAngle);
  const resetManualLabelAngle = useProjectStore((s) => s.resetManualLabelAngle);
  const setManualClusterPosition = useProjectStore((s) => s.setManualClusterPosition);
  const resetManualClusterPosition = useProjectStore((s) => s.resetManualClusterPosition);
  const setManualLegendPosition = useProjectStore((s) => s.setManualLegendPosition);
  const resetManualLegendPosition = useProjectStore((s) => s.resetManualLegendPosition);
  const resetAllManualPositions = useProjectStore((s) => s.resetAllManualPositions);
  const updateMutation = useProjectStore((s) => s.updateMutation);

  const [zoom, setZoom] = useState(0.95);
  const [hovered, setHovered] = useState<HoveredMutationInfo | null>(null);
  const [selectedLabel, setSelectedLabel] = useState<{
    id: string;
    defaultAngle: number;
  } | null>(null);
  const sliderUndoArmedRef = useRef(true);
  const effectiveCanvas = getEffectiveCanvasSize(style);

  const filteredMutations = getFilteredMutations(mutations, filter, style.countMetric);
  const currentManual = manualLabelPositions[activeMode];
  const currentAngles =
    manualLabelPositions[
      activeMode === 'protein-domain' ? 'protein-domain-angles' : 'cdna-exon-angles'
    ] ?? {};
  const currentLegendManual =
    manualLabelPositions[
      activeMode === 'protein-domain' ? 'protein-domain-legend' : 'cdna-exon-legend'
    ] ?? null;
  const currentClusterManual = manualLabelPositions['cdna-exon-clusters'] ?? {};
  const manualLabelIds = new Set([
    ...Object.keys(currentManual),
    ...Object.keys(currentAngles),
  ]);
  const manualCount =
    manualLabelIds.size +
    (currentLegendManual ? 1 : 0) +
    (activeMode === 'cdna-exon' ? Object.keys(currentClusterManual).length : 0);

  useEffect(() => {
    setSelectedLabel(null);
  }, [activeMode]);

  useEffect(() => {
    if (!selectedLabel) return;
    const stillVisible = filteredMutations.some((m) => m.id === selectedLabel.id);
    if (!stillVisible) {
      setSelectedLabel(null);
    }
  }, [filteredMutations, selectedLabel]);

  useEffect(() => {
    if (!selectedLabel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedLabel(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLabel]);

  const handleSelectLabel = (id: string | null, defaultAngle = 0) => {
    sliderUndoArmedRef.current = true;
    setSelectedLabel(id ? { id, defaultAngle } : null);
  };

  const selectedMutation = selectedLabel
    ? filteredMutations.find((m) => m.id === selectedLabel.id) ?? null
    : null;
  const hasSelectedManualAngle =
    Boolean(selectedLabel) &&
    Object.prototype.hasOwnProperty.call(currentAngles, selectedLabel!.id);
  const selectedEffectiveAngle = selectedLabel
    ? (currentAngles[selectedLabel.id] ?? selectedLabel.defaultAngle)
    : 0;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Mode Switcher & Canvas Toolbar */}
      <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Mode Switcher */}
        <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveMode('protein-domain')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeMode === 'protein-domain'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Dna className="w-3.5 h-3.5" />
            <span>{t.mode1Btn}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode('cdna-exon')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
              activeMode === 'cdna-exon'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <GitCommitHorizontal className="w-3.5 h-3.5" />
            <span>{t.mode2Btn}</span>
          </button>
        </div>

        {/* Status & Zoom Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
            {t.showingLabel} <strong>{filteredMutations.length}</strong> / {mutations.length}{' '}
            {t.mutationsWord}
          </span>

          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
            {t.metricLabel}{' '}
            <strong>
              {style.countMetric === 'family_count' ? t.familyCount : t.alleleCount}
            </strong>
          </span>

          {manualCount > 0 && (
            <button
              type="button"
              onClick={() => resetAllManualPositions(activeMode)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200"
              title={t.resetLayoutTitle}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.resetLayout(manualCount)}
            </button>
          )}

          <div className="flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.1) * 10) / 10))}
              className="p-1.5 text-slate-600 hover:bg-slate-100"
              title={t.zoomOutTitle}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2 py-1 text-[11px] font-mono text-slate-700 hover:bg-slate-100 border-x border-slate-200"
              title={t.zoomResetTitle}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.2, Math.round((z + 0.1) * 10) / 10))}
              className="p-1.5 text-slate-600 hover:bg-slate-100"
              title={t.zoomInTitle}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Paper Canvas */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Floating Per-Label Rotation Bar */}
        {selectedLabel && selectedMutation && (
          <div
            className="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-white/95 backdrop-blur border border-indigo-200 rounded-xl shadow-lg px-3 py-1.5 flex flex-wrap items-center gap-2 text-xs max-w-[95%]"
            title={t.rotateHandleHint}
          >
            <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600">
                {t.rotateLabelTitle}
              </span>
              <span className="font-mono font-semibold text-slate-800 max-w-[160px] truncate">
                {selectedMutation.protein_change || selectedMutation.cDNA_change}
              </span>
            </div>

            <div className="flex items-center gap-1">
              {[-90, -45, 0, 45, 90].map((preset) => {
                const active = selectedEffectiveAngle === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setManualLabelAngle(activeMode, selectedLabel.id, preset)
                    }
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:border-indigo-300'
                    }`}
                  >
                    {preset}°
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
              <button
                type="button"
                onClick={() =>
                  setManualLabelAngle(
                    activeMode,
                    selectedLabel.id,
                    selectedEffectiveAngle - 15,
                  )
                }
                className="p-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                title={t.rotateMinus15Title}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={selectedEffectiveAngle}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setManualLabelAngle(
                    activeMode,
                    selectedLabel.id,
                    val,
                    sliderUndoArmedRef.current,
                  );
                  sliderUndoArmedRef.current = false;
                }}
                onPointerUp={() => {
                  sliderUndoArmedRef.current = true;
                }}
                onBlur={() => {
                  sliderUndoArmedRef.current = true;
                }}
                onKeyUp={() => {
                  sliderUndoArmedRef.current = true;
                }}
                className="w-24 accent-indigo-600 cursor-pointer"
              />

              <span className="w-10 text-center font-mono text-[11px] font-semibold text-indigo-700">
                {selectedEffectiveAngle}°
              </span>

              <button
                type="button"
                onClick={() =>
                  setManualLabelAngle(
                    activeMode,
                    selectedLabel.id,
                    selectedEffectiveAngle + 15,
                  )
                }
                className="p-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                title={t.rotatePlus15Title}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeMode === 'cdna-exon' && (
              <div className="flex items-center gap-1 pl-1.5 border-l border-slate-200">
                <span className="text-[10px] font-semibold text-slate-600">
                  {t.selectedMultiplierLabel}
                </span>
                {[
                  { val: null as number | null, label: t.multiplierAutoShort },
                  { val: 0, label: '1×' },
                  { val: 5, label: '5×' },
                  { val: 10, label: '10×' },
                  { val: 20, label: '20×' },
                ].map((opt) => {
                  const curVal = selectedMutation.mode2_multiplier_unit ?? null;
                  const active = curVal === opt.val;
                  return (
                    <button
                      key={String(opt.val)}
                      type="button"
                      onClick={() =>
                        updateMutation(selectedMutation.id, {
                          mode2_multiplier_unit: opt.val,
                        })
                      }
                      className={`px-1.5 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                        active
                          ? 'bg-emerald-600 text-white border-emerald-600 font-semibold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
              <button
                type="button"
                disabled={!hasSelectedManualAngle}
                onClick={() => resetManualLabelAngle(activeMode, selectedLabel.id)}
                title={t.rotateAutoTitle}
                className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                  hasSelectedManualAngle
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    : 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              >
                {t.rotateAutoBtn}
              </button>
              <button
                type="button"
                onClick={() => setSelectedLabel(null)}
                title={t.rotateCloseTitle}
                className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 overflow-auto canvas-backdrop p-6 relative flex items-start justify-center">
          <div
            className="bg-white rounded-lg shadow-lg border border-slate-300/80 origin-top transition-transform duration-100"
            style={{
              transform: `scale(${zoom})`,
              width: effectiveCanvas.width,
              height: effectiveCanvas.height,
            }}
          >
            {activeMode === 'protein-domain' ? (
              <ProteinDomainChart
                svgRef={svgRef}
                gene={gene}
                mutations={filteredMutations}
                style={style}
                manualPositions={currentManual}
                manualAngles={currentAngles}
                manualLegendPosition={currentLegendManual}
                selectedLabelId={selectedLabel?.id ?? null}
                onSelectLabel={handleSelectLabel}
                onCommitLabelPosition={(id, coord) =>
                  setManualLabelPosition('protein-domain', id, coord)
                }
                onCommitLabelAngle={(id, angle) =>
                  setManualLabelAngle('protein-domain', id, angle)
                }
                onResetLabelPosition={(id) =>
                  resetManualLabelPosition('protein-domain', id)
                }
                onCommitLegendPosition={(coord) =>
                  setManualLegendPosition('protein-domain', coord)
                }
                onResetLegendPosition={() =>
                  resetManualLegendPosition('protein-domain')
                }
                onHoverMutation={setHovered}
              />
            ) : (
              <CdnaExonChart
                svgRef={svgRef}
                gene={gene}
                mutations={filteredMutations}
                style={style}
                manualPositions={currentManual}
                manualAngles={currentAngles}
                manualClusterPositions={currentClusterManual}
                manualLegendPosition={currentLegendManual}
                selectedLabelId={selectedLabel?.id ?? null}
                onSelectLabel={handleSelectLabel}
                onCommitLabelPosition={(id, coord) =>
                  setManualLabelPosition('cdna-exon', id, coord)
                }
                onCommitLabelAngle={(id, angle) =>
                  setManualLabelAngle('cdna-exon', id, angle)
                }
                onResetLabelPosition={(id) => resetManualLabelPosition('cdna-exon', id)}
                onCommitClusterPosition={(id, coord) =>
                  setManualClusterPosition(id, coord)
                }
                onResetClusterPosition={(id) => resetManualClusterPosition(id)}
                onCommitLegendPosition={(coord) =>
                  setManualLegendPosition('cdna-exon', coord)
                }
                onResetLegendPosition={() => resetManualLegendPosition('cdna-exon')}
                onHoverMutation={setHovered}
              />
            )}
          </div>

          {/* Bottom-left subtle drag instruction pill */}
          <div className="fixed bottom-4 left-4 pointer-events-none bg-slate-900/80 backdrop-blur text-white text-[11px] px-3 py-1.5 rounded-full shadow flex items-center gap-1.5 z-10">
            <Info className="w-3.5 h-3.5 text-indigo-300" />
            <span>
              {activeMode === 'cdna-exon' ? t.dragHintMode2 : t.dragHintMode1}
            </span>
          </div>

          {/* Floating Hover Tooltip */}
          {hovered && (
            <div
              className="fixed z-40 pointer-events-none bg-slate-900/95 text-white rounded-lg shadow-xl border border-slate-700 px-3 py-2 text-xs max-w-xs"
              style={{
                left: Math.min(window.innerWidth - 260, hovered.clientX + 14),
                top: Math.min(window.innerHeight - 150, hovered.clientY + 14),
              }}
            >
              <div className="font-bold text-indigo-300 font-mono">
                {hovered.mutation.protein_change || hovered.mutation.cDNA_change}
              </div>
              {hovered.mutation.cDNA_change && (
                <div className="text-[11px] text-slate-300 font-mono">
                  cDNA: {hovered.mutation.cDNA_change}
                </div>
              )}
              <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
                <span className="text-slate-400">{t.ttType}</span>
                <span className="font-medium">{hovered.mutation.mutation_type}</span>
                <span className="text-slate-400">{t.ttPosition}</span>
                <span>
                  {hovered.mutation.position_aa ?? '?'} aa / {hovered.mutation.position_bp ?? '?'} bp
                </span>
                <span className="text-slate-400">{t.ttFamilyAllele}</span>
                <span className="font-semibold text-emerald-300">
                  {t.ttFamilyAlleleVal(
                    hovered.mutation.patient_or_allele_count.family_count,
                    hovered.mutation.patient_or_allele_count.allele_count,
                  )}
                </span>
                <span className="text-slate-400">{t.ttPhenotype}</span>
                <span>{hovered.mutation.phenotype_or_type}</span>
                {hovered.mutation.exon && (
                  <>
                    <span className="text-slate-400">{t.ttExon}</span>
                    <span>{hovered.mutation.exon}</span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
