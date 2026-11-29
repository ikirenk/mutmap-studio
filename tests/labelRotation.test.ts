import { describe, expect, it, beforeEach } from 'vitest';
import {
  ManualLabelPositionsSchema,
  normalizeLabelAngle,
} from '../src/types/schema';
import { useProjectStore } from '../src/store/useProjectStore';

describe('normalizeLabelAngle', () => {
  it('wraps arbitrary degree values cleanly into [-180, 180] without -0', () => {
    expect(normalizeLabelAngle(0)).toBe(0);
    expect(Object.is(normalizeLabelAngle(-0), -0)).toBe(false);
    expect(Object.is(normalizeLabelAngle(-360), -0)).toBe(false);
    expect(normalizeLabelAngle(180)).toBe(180);
    expect(normalizeLabelAngle(-180)).toBe(-180);
    expect(normalizeLabelAngle(270)).toBe(-90);
    expect(normalizeLabelAngle(-270)).toBe(90);
    expect(normalizeLabelAngle(-45.4)).toBe(-45);
    expect(normalizeLabelAngle(44.6)).toBe(45);
  });
});

describe('ManualLabelPositionsSchema angle backwards-compatibility', () => {
  it('defaults protein-domain-angles and cdna-exon-angles to empty objects', () => {
    const parsed = ManualLabelPositionsSchema.parse({
      'protein-domain': {},
      'cdna-exon': {},
    });
    expect(parsed['protein-domain-angles']).toEqual({});
    expect(parsed['cdna-exon-angles']).toEqual({});
  });
});

describe('useProjectStore per-label rotation lifecycle', () => {
  beforeEach(() => {
    useProjectStore.getState().loadSampleProject();
  });

  it('sets, undoes, redoes, and resets individual label angles independently', () => {
    const store = useProjectStore.getState();

    // Set angle for m1 only without touching m2 or pinning coordinates
    store.setManualLabelAngle('protein-domain', 'm1', -30);
    store.setManualLabelAngle('cdna-exon', 'm2', 45);

    let state = useProjectStore.getState();
    expect(state.manualLabelPositions['protein-domain-angles']).toEqual({ m1: -30 });
    expect(state.manualLabelPositions['cdna-exon-angles']).toEqual({ m2: 45 });
    expect(state.manualLabelPositions['protein-domain']).toEqual({});

    // Slider ticks with recordHistory=false update angle without adding extra undo frames
    const undoDepthBeforeSlider = state.undoStack.length;
    state.setManualLabelAngle('protein-domain', 'm1', -35, true);
    state.setManualLabelAngle('protein-domain', 'm1', -40, false);
    state.setManualLabelAngle('protein-domain', 'm1', -45, false);
    state = useProjectStore.getState();
    expect(state.manualLabelPositions['protein-domain-angles']).toEqual({ m1: -45 });
    expect(state.undoStack.length).toBe(undoDepthBeforeSlider + 1);

    // Undo / Redo preserves exact per-label angles
    state.undo();
    expect(useProjectStore.getState().manualLabelPositions['protein-domain-angles']).toEqual({
      m1: -30,
    });
    useProjectStore.getState().redo();
    expect(useProjectStore.getState().manualLabelPositions['protein-domain-angles']).toEqual({
      m1: -45,
    });

    // Resetting angle only keeps manual position intact
    useProjectStore.getState().setManualLabelPosition('protein-domain', 'm1', { x: 200, y: 150 });
    useProjectStore.getState().resetManualLabelAngle('protein-domain', 'm1');
    state = useProjectStore.getState();
    expect(state.manualLabelPositions['protein-domain-angles']).toEqual({});
    expect(state.manualLabelPositions['protein-domain']).toEqual({ m1: { x: 200, y: 150 } });

    // Double-click reset (resetManualLabelPosition) clears both position and angle for that label
    state.setManualLabelAngle('protein-domain', 'm1', 60);
    useProjectStore.getState().resetManualLabelPosition('protein-domain', 'm1');
    state = useProjectStore.getState();
    expect(state.manualLabelPositions['protein-domain']).toEqual({});
    expect(state.manualLabelPositions['protein-domain-angles']).toEqual({});

    // Reset all clears active mode angles too
    state.setManualLabelAngle('cdna-exon', 'm1', -90);
    useProjectStore.getState().resetAllManualPositions('cdna-exon');
    expect(useProjectStore.getState().manualLabelPositions['cdna-exon-angles']).toEqual({});
  });
});

