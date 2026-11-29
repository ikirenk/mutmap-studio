import { describe, expect, it } from 'vitest';
import {
  bisectTableChunk,
  deduplicateMutations,
  segmentLongTextLine,
  splitTableIntoChunks,
} from '../src/services/ai/chunker';
import { MutationRecord } from '../src/types/schema';

describe('splitTableIntoChunks', () => {
  it('repeats table headers across every chunk and preserves wrapped continuation lines', () => {
    const header = 'Exon\tcDNA change\tProtein change\tMutation type\tFamilies(Alleles)\tPhenotype';
    const rows: string[] = [header];
    for (let i = 1; i <= 35; i++) {
      if (i === 5) {
        rows.push(`Ex-5\tc.${i * 10}G>A`);
        rows.push(`    p.Gly${i}Ser\tMissense\t${i}(${i * 2})\tLAD-I0`);
      } else {
        rows.push(`Ex-5\tc.${i * 10}G>A\tp.Gly${i}Ser\tMissense\t${i}(${i * 2})\tLAD-I0`);
      }
    }

    const chunks = splitTableIntoChunks(rows.join('\n'), {
      maxLinesPerChunk: 15,
      overlapLines: 1,
    });

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const chunk of chunks) {
      expect(chunk.headerBlock).toContain('cDNA change');
      expect(chunk.fullText.startsWith(header)).toBe(true);
    }

    // Continuation line from row 5 should be merged with c.50G>A
    expect(chunks[0].bodyText).toContain('c.50G>A p.Gly5Ser');
  });

  it('returns empty array for blank input', () => {
    expect(splitTableIntoChunks('   \n\n  ')).toEqual([]);
  });

  it('splits giant single-line HGVS paste into bounded chunks with repeated header', () => {
    const header = 'Exon cDNA change Protein change Mutation type Families(Alleles) Phenotype';
    const variants = Array.from({ length: 120 }, (_, idx) => {
      const n = idx + 1;
      return `Ex-${(n % 12) + 2} c.${n * 15}G>A p.Gly${n * 5}Ser Missense ${n}(${n * 2}) LAD-I0`;
    }).join(' ');
    const giantLine = `${header} ${variants}`;
    expect(giantLine.length).toBeGreaterThan(5000);

    const chunks = splitTableIntoChunks(giantLine, {
      maxLinesPerChunk: 25,
      maxCharsPerChunk: 1500,
      overlapLines: 1,
    });

    expect(chunks.length).toBeGreaterThanOrEqual(4);
    for (const chunk of chunks) {
      expect(chunk.fullText.length).toBeLessThanOrEqual(1500);
      expect(chunk.headerBlock).toContain('cDNA change');
      expect(chunk.fullText.startsWith(header)).toBe(true);
    }
  });

  it('splits an oversized single-line text without HGVS markers into overlapping character chunks', () => {
    const words = Array.from({ length: 800 }, (_, i) => `variant_record_${i}_details;`).join(' ');
    expect(words.length).toBeGreaterThan(10000);

    const segs = segmentLongTextLine(words, 1800, 150);
    expect(segs.length).toBeGreaterThanOrEqual(6);
    for (const seg of segs) {
      expect(seg.length).toBeLessThanOrEqual(1800);
    }

    const chunks = splitTableIntoChunks(words, {
      maxLinesPerChunk: 25,
      maxCharsPerChunk: 2000,
    });
    expect(chunks.length).toBeGreaterThanOrEqual(5);
    for (const chunk of chunks) {
      expect(chunk.fullText.length).toBeLessThanOrEqual(2000);
    }
  });

  it('bisects both multi-row and single-row chunks while preserving headerBlock', () => {
    const multi = splitTableIntoChunks(
      'Exon\tcDNA\tProtein\nEx-2\tc.10G>A\tp.Val4Met\nEx-3\tc.20C>T\tp.Ala7Val\nEx-4\tc.30G>C\tp.Gly10Ala\nEx-5\tc.40A>G\tp.Ser14Gly',
      { maxLinesPerChunk: 10 },
    );
    const bigBody = Array.from({ length: 20 }, (_, i) => `Ex-5\tc.${100 + i * 3}G>A\tp.Gly${30 + i}Ser\tMissense\t2(4)\tLAD-I0`).join('\n');
    const bigChunks = splitTableIntoChunks(`Exon\tcDNA\tProtein\n${bigBody}`, {
      maxLinesPerChunk: 30,
      maxCharsPerChunk: 4000,
    });
    expect(multi.length).toBe(1);
    const multiHalves = bisectTableChunk(bigChunks[0]);
    expect(multiHalves).not.toBeNull();
    expect(multiHalves![0].headerBlock).toContain('cDNA');
    expect(multiHalves![1].headerBlock).toContain('cDNA');
    expect(multiHalves![0].rowCount + multiHalves![1].rowCount).toBe(20);

    const singleGiantChunk = {
      index: 0,
      totalChunks: 1,
      headerBlock: 'cDNA Protein Type',
      bodyText: Array.from({ length: 40 }, (_, i) => `row_${i}_alpha_beta_gamma`).join(' '),
      fullText: '',
      rowCount: 1,
    };
    const singleHalves = bisectTableChunk(singleGiantChunk);
    expect(singleHalves).not.toBeNull();
    expect(singleHalves![0].headerBlock).toBe('cDNA Protein Type');
    expect(singleHalves![0].bodyText.length).toBeLessThan(singleGiantChunk.bodyText.length);
    expect(singleHalves![1].bodyText.length).toBeLessThan(singleGiantChunk.bodyText.length);
  });
});

describe('deduplicateMutations', () => {
  it('removes identical overlap records while preserving distinct phenotypes or variants', () => {
    const base: MutationRecord = {
      id: 'm1',
      cDNA_change: 'c.850G>A',
      protein_change: 'p.Gly284Ser',
      position_aa: 284,
      position_bp: 850,
      exon: 'Ex-8',
      mutation_type: 'Missense',
      patient_or_allele_count: { raw: '30(58)', family_count: 30, allele_count: 58 },
      phenotype_or_type: 'LAD-I0',
      side_override: 'auto',
    };

    const dup: MutationRecord = { ...base, id: 'm2' };
    const otherPheno: MutationRecord = {
      ...base,
      id: 'm3',
      phenotype_or_type: 'LAD-I-',
      patient_or_allele_count: { raw: '2(4)', family_count: 2, allele_count: 4 },
    };

    const deduped = deduplicateMutations([base, dup, otherPheno]);
    expect(deduped).toHaveLength(2);
    expect(deduped[0].id).toBe('m1');
    expect(deduped[1].id).toBe('m3');
  });
});
