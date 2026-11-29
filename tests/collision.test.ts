import { describe, expect, it } from 'vitest';
import {
  computeLeaderPolyline,
  computeMode1Layout,
  LabelLayoutResult,
} from '../src/visualization/collision';

function parsePolylinePoints(pointsStr: string): Array<{ x: number; y: number }> {
  return pointsStr
    .trim()
    .split(/\s+/)
    .map((pair) => {
      const [x, y] = pair.split(',').map(Number);
      return { x, y };
    });
}

function boxesOverlap(a: LabelLayoutResult, b: LabelLayoutResult): boolean {
  const aLeft = a.labelX - a.boxWidth / 2;
  const aRight = a.labelX + a.boxWidth / 2;
  const aTop = a.labelY - a.boxHeight / 2;
  const aBottom = a.labelY + a.boxHeight / 2;

  const bLeft = b.labelX - b.boxWidth / 2;
  const bRight = b.labelX + b.boxWidth / 2;
  const bTop = b.labelY - b.boxHeight / 2;
  const bBottom = b.labelY + b.boxHeight / 2;

  return !(aRight <= bLeft || aLeft >= bRight || aBottom <= bTop || aTop >= bBottom);
}

describe('computeMode1Layout collision avoidance', () => {
  it('places dense hotspot mutations without overlapping bounding boxes', () => {
    // 10 clustered mutations within 40px of each other
    const items = Array.from({ length: 10 }, (_, idx) => ({
      id: `m-${idx}`,
      anchorX: 400 + idx * 4,
      side: 'top' as const,
      text: `p.Gly${280 + idx}Ser (${idx + 1})`,
    }));

    const layout = computeMode1Layout(items, {
      minX: 50,
      maxX: 1150,
      barTopY: 360,
      barBottomY: 400,
      fontSize: 10.5,
      symbolSize: 6,
      layoutMode: 'horizontal-tiered',
      topBoundaryY: 60,
      bottomBoundaryY: 680,
    });

    const results = Array.from(layout.values());
    expect(results).toHaveLength(10);

    for (let i = 0; i < results.length; i++) {
      expect(results[i].labelX - results[i].boxWidth / 2).toBeGreaterThanOrEqual(49.5);
      expect(results[i].labelX + results[i].boxWidth / 2).toBeLessThanOrEqual(1150.5);
      for (let j = i + 1; j < results.length; j++) {
        expect(boxesOverlap(results[i], results[j])).toBe(false);
      }
    }
  });
});

describe('computeLeaderPolyline diagonal fan behavior', () => {
  it.each(['vertical-90', 'angled-45'] as const)(
    'produces genuine diagonal middle segments for both top and bottom in %s mode',
    (layoutMode) => {
      const barTopY = 300;
      const barBottomY = 330;
      const rulerY = barBottomY + 18;

      const items = [
        ...Array.from({ length: 8 }, (_, idx) => ({
          id: `top-${idx}`,
          anchorX: 350 + idx * 5,
          side: 'top' as const,
          text: `p.Arg${10 + idx}Trp (1)`,
        })),
        ...Array.from({ length: 8 }, (_, idx) => ({
          id: `bot-${idx}`,
          anchorX: 350 + idx * 5,
          side: 'bottom' as const,
          text: `p.Gly${20 + idx}Asp (1)`,
        })),
      ];

      const layout = computeMode1Layout(items, {
        minX: 50,
        maxX: 1150,
        barTopY: barTopY - 18,
        barBottomY: rulerY + 12,
        fontSize: 10.5,
        symbolSize: 6,
        layoutMode,
        topBoundaryY: 72,
        bottomBoundaryY: 650,
      });

      let checkedDisplaced = 0;
      for (const item of items) {
        const res = layout.get(item.id)!;
        const pts = parsePolylinePoints(
          computeLeaderPolyline(
            res.anchorX,
            barTopY,
            barBottomY,
            res.labelX,
            res.labelY,
            res.boxHeight,
          ),
        );

        if (Math.abs(res.labelX - res.anchorX) >= 3) {
          checkedDisplaced++;
          expect(pts).toHaveLength(4);
          expect(pts[0].x).toBeCloseTo(pts[1].x, 1);
          expect(pts[2].x).toBeCloseTo(pts[3].x, 1);
          expect(Math.abs(pts[2].y - pts[1].y)).toBeGreaterThanOrEqual(12);

          if (item.side === 'top') {
            expect(pts[0].y).toBeGreaterThan(pts[1].y);
            expect(pts[1].y).toBeGreaterThan(pts[2].y);
            expect(pts[2].y).toBeGreaterThan(pts[3].y);
          } else {
            expect(pts[0].y).toBeLessThan(pts[1].y);
            expect(pts[1].y).toBeLessThan(pts[2].y);
            expect(pts[2].y).toBeLessThan(pts[3].y);
          }
        }
      }

      expect(checkedDisplaced).toBeGreaterThanOrEqual(8);
    },
  );

  it('keeps a non-horizontal diagonal segment even on tight 26px top vertical spans', () => {
    const pts = parsePolylinePoints(computeLeaderPolyline(300, 300, 330, 340, 264, 16));
    expect(pts).toHaveLength(4);
    expect(pts[1].y).not.toBeCloseTo(pts[2].y, 1);
    expect(Math.abs(pts[2].y - pts[1].y)).toBeGreaterThan(10);
    expect(pts[0].y).toBeGreaterThan(pts[1].y);
    expect(pts[1].y).toBeGreaterThan(pts[2].y);
    expect(pts[2].y).toBeGreaterThan(pts[3].y);
  });

  it('falls back cleanly to a 2-point straight line when vertically aligned or dragged onto the bar edge', () => {
    const alignedPts = parsePolylinePoints(computeLeaderPolyline(300, 300, 330, 301.5, 240, 16));
    expect(alignedPts).toHaveLength(2);

    const closeEdgePts = parsePolylinePoints(computeLeaderPolyline(300, 300, 330, 340, 290, 16));
    expect(closeEdgePts).toHaveLength(2);
  });
});
