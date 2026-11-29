import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSampleProject } from '../src/data/sampleITGB2';
import {
  AUTOSAVE_STORAGE_KEY,
  RECENT_PROJECTS_STORAGE_KEY,
  clearRecentProjects,
  listRecentProjects,
  loadAutoSaveSnapshot,
  removeRecentProject,
  saveAutoSaveSnapshot,
  upsertRecentProject,
} from '../src/services/recentProjects';
import {
  GENE_CACHE_STORAGE_KEY,
  clearGeneStructureCache,
  fetchGeneStructureFromApis,
  getCachedGeneStructure,
  listCachedGeneSymbols,
} from '../src/services/bio/geneFetcher';
import {
  parseMutationsWithAI,
  resolveRequestTimeoutMs,
} from '../src/services/ai/parser';
import { useProjectStore } from '../src/store/useProjectStore';
import {
  DEFAULT_AI_SETTINGS,
  ManualLabelPositionsSchema,
  StyleConfigSchema,
  createDefaultMutationStyles,
  createDefaultStyleConfig,
  getEffectiveCanvasSize,
} from '../src/types/schema';
import { computeLegendSafeInsets } from '../src/visualization/ChartLegend';
import { applyLabelTruncation } from '../src/visualization/labelFormat';
import {
  decomposeCountWithMultiplier,
  resolveEffectiveMultiplier,
} from '../src/visualization/stackCluster';

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Mode 2 multiplier symbol decomposition', () => {
  it('splits counts into N-multiplier symbols plus remainder singles when enabled', () => {
    expect(decomposeCountWithMultiplier(23, 5, true)).toEqual({
      multiCount: 4,
      singleCount: 3,
      totalSymbols: 7,
    });
    expect(decomposeCountWithMultiplier(30, 10, true)).toEqual({
      multiCount: 3,
      singleCount: 0,
      totalSymbols: 3,
    });
    expect(decomposeCountWithMultiplier(3, 5, true)).toEqual({
      multiCount: 0,
      singleCount: 3,
      totalSymbols: 3,
    });
    expect(decomposeCountWithMultiplier(23, 5, false)).toEqual({
      multiCount: 0,
      singleCount: 23,
      totalSymbols: 23,
    });
  });

  it('resolves per-mutation multiplier overrides cleanly against global settings', () => {
    expect(resolveEffectiveMultiplier(false, 5, null)).toEqual({ enabled: false, unit: 5 });
    expect(resolveEffectiveMultiplier(false, 5, 10)).toEqual({ enabled: true, unit: 10 });
    expect(resolveEffectiveMultiplier(true, 5, null)).toEqual({ enabled: true, unit: 5 });
    expect(resolveEffectiveMultiplier(true, 5, 0)).toEqual({ enabled: false, unit: 1 });
    expect(resolveEffectiveMultiplier(true, 5, 20)).toEqual({ enabled: true, unit: 20 });
  });
});

describe('Long label truncation & numbered footnotes', () => {
  it('truncates long labels with numbered markers and deduplicates identical footnote text', () => {
    const res = applyLabelTruncation(
      [
        { id: '1', fullText: 'p.Gly284Ser (3)' },
        { id: '2', fullText: 'p.Pro157SerArgValHisProProAlaIleAlaAlaLysPro (1)' },
        { id: '3', fullText: 'p.Pro157SerArgValHisProProAlaIleAlaAlaLysPro (1)' },
        { id: '4', fullText: 'p.Ile20Metfs*30? (del. exon 2?) (1)' },
      ],
      { enabled: true, maxLength: 22 },
    );

    expect(res.displayById.get('1')).toBe('p.Gly284Ser (3)');
    expect(res.displayById.get('2')).toMatch(/…\[1\]$/);
    expect(res.displayById.get('2')!.length).toBeLessThanOrEqual(22);
    expect(res.displayById.get('3')).toBe(res.displayById.get('2'));
    expect(res.displayById.get('4')).toMatch(/…\[2\]$/);
    expect(res.footnotes).toHaveLength(2);
    expect(res.footnotes[0]).toMatchObject({
      index: 1,
      fullLabel: 'p.Pro157SerArgValHisProProAlaIleAlaAlaLysPro (1)',
    });
  });

  it('keeps full labels when disabled', () => {
    const longName = 'p.Pro157SerArgValHisProProAlaIleAlaAlaLysPro (1)';
    const res = applyLabelTruncation([{ id: '1', fullText: longName }], {
      enabled: false,
      maxLength: 20,
    });
    expect(res.displayById.get('1')).toBe(longName);
    expect(res.footnotes).toEqual([]);
  });
});

describe('Schema defaults and draggable legend store lifecycle', () => {
  it('defaults new StyleConfig and ManualLabelPositions legend fields cleanly', () => {
    const parsedStyle = StyleConfigSchema.parse({
      mutationStyles: createDefaultMutationStyles(),
    });
    expect(parsedStyle.truncateLongLabels).toBe(false);
    expect(parsedStyle.maxLabelLength).toBe(24);
    expect(parsedStyle.showTruncatedFootnote).toBe(true);
    expect(parsedStyle.mode2UseMultiplierSymbol).toBe(false);
    expect(parsedStyle.mode2MultiplierUnit).toBe(5);
    expect(parsedStyle.mode2MultiplierShape).toBe('square-nested');
    expect(parsedStyle.paddingTop).toBe(0);
    expect(parsedStyle.paddingBottom).toBe(0);
    expect(parsedStyle.paddingLeft).toBe(0);
    expect(parsedStyle.paddingRight).toBe(0);
    expect(parsedStyle.avoidLegendOverlap).toBe(false);
    expect(parsedStyle.canvasExpandTop).toBe(0);
    expect(parsedStyle.canvasExpandBottom).toBe(0);
    expect(parsedStyle.canvasExpandLeft).toBe(0);
    expect(parsedStyle.canvasExpandRight).toBe(0);

    const parsedManual = ManualLabelPositionsSchema.parse({
      'protein-domain': {},
      'cdna-exon': {},
    });
    expect(parsedManual['protein-domain-legend']).toBeNull();
    expect(parsedManual['cdna-exon-legend']).toBeNull();
  });

  it('sets, undoes, redoes, and resets legend position in store', () => {
    useProjectStore.getState().loadSampleProject();
    useProjectStore.getState().setManualLegendPosition('protein-domain', { x: 420, y: 80 });
    expect(useProjectStore.getState().manualLabelPositions['protein-domain-legend']).toEqual({
      x: 420,
      y: 80,
    });

    useProjectStore.getState().undo();
    expect(useProjectStore.getState().manualLabelPositions['protein-domain-legend']).toBeNull();

    useProjectStore.getState().redo();
    expect(useProjectStore.getState().manualLabelPositions['protein-domain-legend']).toEqual({
      x: 420,
      y: 80,
    });

    useProjectStore.getState().resetAllManualPositions('protein-domain');
    expect(useProjectStore.getState().manualLabelPositions['protein-domain-legend']).toBeNull();
  });

  it('computes safe legend insets for preset and manually dragged positions', () => {
    const sample = createSampleProject();
    const baseStyle = createDefaultStyleConfig({ avoidLegendOverlap: false, legendPosition: 'top-right' });
    expect(computeLegendSafeInsets(baseStyle, sample.mutations, null)).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });

    const rightAvoid = createDefaultStyleConfig({ avoidLegendOverlap: true, legendPosition: 'top-right' });
    const rightInsets = computeLegendSafeInsets(rightAvoid, sample.mutations, null);
    expect(rightInsets.right).toBeGreaterThan(100);
    expect(rightInsets.left).toBe(0);

    const leftAvoid = createDefaultStyleConfig({ avoidLegendOverlap: true, legendPosition: 'top-left' });
    const leftInsets = computeLegendSafeInsets(leftAvoid, sample.mutations, null);
    expect(leftInsets.left).toBeGreaterThan(100);
    expect(leftInsets.right).toBe(0);

    const bottomCenterAvoid = createDefaultStyleConfig({
      avoidLegendOverlap: true,
      legendPosition: 'bottom-center',
    });
    const bottomInsets = computeLegendSafeInsets(bottomCenterAvoid, sample.mutations, null);
    expect(bottomInsets.bottom).toBeGreaterThan(30);

    const hiddenAvoid = createDefaultStyleConfig({ avoidLegendOverlap: true, legendPosition: 'hidden' });
    expect(computeLegendSafeInsets(hiddenAvoid, sample.mutations, null)).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });

    // Manually dragged near top center reserves top inset
    const topDraggedInsets = computeLegendSafeInsets(rightAvoid, sample.mutations, {
      x: 500,
      y: 20,
    });
    expect(topDraggedInsets.top).toBeGreaterThan(80);
  });

  it('computes expanded workable canvas dimensions cleanly without altering base width/height', () => {
    const expanded = createDefaultStyleConfig({
      width: 1200,
      height: 720,
      canvasExpandTop: 150,
      canvasExpandBottom: 80,
      canvasExpandLeft: 40,
      canvasExpandRight: 60,
    });
    expect(getEffectiveCanvasSize(expanded)).toEqual({
      width: 1300,
      height: 950,
    });
  });
});

describe('Auto-save, Recent Projects, and Gene Cache (localStorage)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createMockStorage() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves/restores auto-save snapshots and manages deduplicated recent projects', () => {
    const p1 = createSampleProject();
    saveAutoSaveSnapshot(p1);
    const restored = loadAutoSaveSnapshot();
    expect(restored?.project.metadata.projectName).toBe(p1.metadata.projectName);
    expect(window.localStorage.getItem(AUTOSAVE_STORAGE_KEY)).toBeTruthy();

    upsertRecentProject(p1);
    const p2 = createSampleProject();
    p2.metadata.projectName = 'CYBA Cohort';
    p2.geneStructure.geneSymbol = 'CYBA';
    upsertRecentProject(p2);

    // Updating existing p1 moves it to the top without creating duplicates
    upsertRecentProject(p1);
    const list = listRecentProjects();
    expect(list).toHaveLength(2);
    expect(list[0].geneSymbol).toBe('ITGB2');
    expect(list[1].geneSymbol).toBe('CYBA');

    removeRecentProject(list[1].id);
    expect(listRecentProjects()).toHaveLength(1);

    clearRecentProjects();
    expect(listRecentProjects()).toEqual([]);
    expect(window.localStorage.getItem(RECENT_PROJECTS_STORAGE_KEY)).toBeNull();
  });

  it('caches UniProt/Ensembl gene structure responses and supports forceRefresh', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('uniprot.org')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                primaryAccession: 'P13498',
                proteinDescription: {
                  recommendedName: { fullName: { value: 'Cytochrome b-245 light chain' } },
                },
                sequence: { length: 195 },
                features: [
                  {
                    type: 'Transmembrane',
                    description: 'Helical',
                    location: { start: { value: 10 }, end: { value: 30 } },
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          strand: 1,
          Transcript: [
            {
              id: 'ENST00000261623',
              is_canonical: 1,
              Exon: [{ start: 100, end: 199 }],
              Translation: { start: 100, end: 199, length: 33 },
            },
          ],
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchGeneStructureFromApis('cyba');
    expect(first.fromCache).toBe(false);
    expect(first.geneStructure.proteinLengthAa).toBe(195);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(listCachedGeneSymbols()).toEqual(['CYBA']);
    expect(getCachedGeneStructure('CYBA')?.fromCache).toBe(true);
    expect(window.localStorage.getItem(GENE_CACHE_STORAGE_KEY)).toBeTruthy();

    // Second call uses local cache without firing network requests
    const second = await fetchGeneStructureFromApis('CYBA');
    expect(second.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // forceRefresh=true bypasses cache
    const refreshed = await fetchGeneStructureFromApis('CYBA', { forceRefresh: true });
    expect(refreshed.fromCache).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    clearGeneStructureCache();
    expect(listCachedGeneSymbols()).toEqual([]);
  });
});

describe('AI timeout configuration and single-prompt mode', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clamps configurable timeout cleanly between 15s and 600s', () => {
    expect(resolveRequestTimeoutMs({ ...DEFAULT_AI_SETTINGS, requestTimeoutSec: undefined })).toBe(
      120_000,
    );
    expect(resolveRequestTimeoutMs({ ...DEFAULT_AI_SETTINGS, requestTimeoutSec: 5 })).toBe(
      15_000,
    );
    expect(resolveRequestTimeoutMs({ ...DEFAULT_AI_SETTINGS, requestTimeoutSec: 240 })).toBe(
      240_000,
    );
    expect(resolveRequestTimeoutMs({ ...DEFAULT_AI_SETTINGS, requestTimeoutSec: 9999 })).toBe(
      600_000,
    );
  });

  it('sends the full pasted text in a single request when singlePromptMode is enabled', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  mutations: [
                    {
                      cDNA_change: 'c.100G>A',
                      protein_change: 'p.Gly34Arg',
                      mutation_type: 'Missense',
                      patient_or_allele_count: { family_count: 2, allele_count: 3 },
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const manyRows = Array.from(
      { length: 40 },
      (_, idx) => `c.${10 + idx}G>A\tp.Gly${10 + idx}Ser\tMissense\t1(1)\tLAD-I`,
    ).join('\n');

    const res = await parseMutationsWithAI(manyRows, {
      ...DEFAULT_AI_SETTINGS,
      provider: 'openai',
      openaiApiKey: 'sk-test-key',
      chunkMaxLines: 5,
      singlePromptMode: true,
      requestTimeoutSec: 300,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.chunksProcessed).toBe(1);
    expect(res.mutations).toHaveLength(1);
  });
});
