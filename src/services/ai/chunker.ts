import { MutationRecord } from '../../types/schema';

export interface TableChunk {
  index: number;
  totalChunks: number;
  headerBlock: string;
  bodyText: string;
  fullText: string;
  rowCount: number;
}

export interface ChunkOptions {
  maxLinesPerChunk?: number;
  maxCharsPerChunk?: number;
  overlapLines?: number;
}

const HEADER_KEYWORDS = [
  'exon',
  'ekzon',
  'cdna',
  'protein',
  'nucleotide',
  'amino',
  'mutation',
  'mutasyon',
  'variant',
  'varyant',
  'allele',
  'allel',
  'family',
  'families',
  'aile',
  'patient',
  'patients',
  'hasta',
  'phenotype',
  'fenotip',
  'type',
  'tip',
  'domain',
  'reference',
  'location',
  'position',
  'hgvs',
];

const VARIANT_START_RE =
  /^(?:c\.|g\.|m\.|r\.|ex(?:on)?\s*[-]?\d+|intron\s*\d+|\d+\s*(?:\t|,|;|\s{2,})|IVS\d+)/i;

function looksLikeHeaderLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/\bc\.\d+|\bp\.[A-Z][a-z]{2}\d+|\bp\.[A-Z]\d+/.test(trimmed)) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  let matches = 0;
  for (const kw of HEADER_KEYWORDS) {
    if (lower.includes(kw)) matches += 1;
  }
  return matches >= 2;
}

function isSeparatorLine(line: string): boolean {
  return /^[\s\-=_|+|:]+$/.test(line);
}

function startsNewTableRow(line: string, prevLine: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  const leadingSpaces = line.length - line.trimStart().length;

  // Indented continuation of a split row (e.g. wrapped "    p.Gly5Ser  Missense  5(10)")
  if (leadingSpaces >= 3 && !VARIANT_START_RE.test(trimmed)) {
    return false;
  }
  if (/^p\./i.test(trimmed) && /\bc\./i.test(prevLine) && !/\bp\./i.test(prevLine)) {
    return false;
  }
  if (VARIANT_START_RE.test(trimmed)) return true;
  if (/\t/.test(line) || /\s{2,}/.test(trimmed)) {
    return true;
  }
  return true;
}

function splitStringByBudget(
  text: string,
  maxChars: number,
  charOverlap = 160,
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const safeMax = Math.max(250, maxChars);
  if (trimmed.length <= safeMax) return [trimmed];

  const safeOverlap = Math.min(charOverlap, Math.floor(safeMax * 0.25));
  const out: string[] = [];
  let start = 0;

  while (start < trimmed.length) {
    if (trimmed.length - start <= safeMax) {
      out.push(trimmed.slice(start).trim());
      break;
    }

    const hardEnd = start + safeMax;
    const searchFloor = start + Math.floor(safeMax * 0.55);
    let splitEnd = -1;

    // Prefer splitting at strong record delimiters near the budget limit
    for (const sep of [';', '|', '\t', '. ', ', ', ' ']) {
      const idx = trimmed.lastIndexOf(sep, hardEnd);
      if (idx >= searchFloor) {
        splitEnd = idx + (sep === '. ' || sep === ', ' || sep === ' ' ? 1 : sep.length);
        break;
      }
    }

    if (splitEnd <= start) {
      splitEnd = hardEnd;
    }

    const piece = trimmed.slice(start, splitEnd).trim();
    if (piece) out.push(piece);

    const nextStart = Math.max(start + 1, splitEnd - safeOverlap);
    if (nextStart <= start) {
      start = splitEnd;
    } else {
      start = nextStart;
    }
  }

  return out;
}

/**
 * Breaks an oversized single-line paste into logical segments along biological
 * boundaries (Exon / IVS / c. / p.) when present, falling back to overlapping
 * delimiter-aware character chunks if needed.
 */
export function segmentLongTextLine(
  line: string,
  maxChars: number,
  charOverlap = 160,
): string[] {
  const trimmed = line.trim();
  if (!trimmed) return [];
  const safeMax = Math.max(250, maxChars);

  if (trimmed.length <= 260) {
    return [trimmed];
  }

  const bioBoundaryPatterns = [
    /(?<=\s)(?=(?:Ex(?:on)?[-\s]?\d+|IVS\d+)\b)/gi,
    /(?<=[\s;,|])(?=c\.\d+)/gi,
    /(?<=[\s;,|])(?=p\.[A-Z][a-z]{2}\d+)/g,
  ];

  let bioParts: string[] = [trimmed];
  for (const regex of bioBoundaryPatterns) {
    const parts = trimmed
      .split(regex)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    if (parts.length >= 3) {
      bioParts = parts;
      break;
    }
  }

  const segments: string[] = [];
  for (const part of bioParts) {
    if (part.length <= safeMax) {
      segments.push(part);
    } else {
      segments.push(...splitStringByBudget(part, safeMax, charOverlap));
    }
  }
  return segments;
}

/**
 * Splits messy scientific copy-paste mutation tables into overlapping chunks,
 * grouping wrapped PDF continuation lines with their preceding row, segmenting
 * giant single-line pastes along biological boundaries, and repeating the detected
 * table header in every chunk.
 */
export function splitTableIntoChunks(
  rawText: string,
  options: ChunkOptions = {},
): TableChunk[] {
  const maxLinesPerChunk = Math.max(5, options.maxLinesPerChunk ?? 25);
  const maxCharsPerChunk = Math.max(800, options.maxCharsPerChunk ?? 3200);
  const overlapLines = Math.max(0, Math.min(5, options.overlapLines ?? 1));

  const normalized = rawText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  let rawLines = normalized
    .split('\n')
    .filter((l) => l.trim().length > 0 && !isSeparatorLine(l));

  if (rawLines.length === 0) return [];

  // Handle giant single-line pastes by pre-segmenting along biological markers / budgets
  if (rawLines.length === 1 && rawLines[0].length > 260) {
    const segs = segmentLongTextLine(
      rawLines[0],
      Math.max(400, maxCharsPerChunk - 250),
    );
    if (segs.length > 1) {
      rawLines = segs;
    }
  }

  const headerLines: string[] = [];
  let startIdx = 0;
  for (let i = 0; i < Math.min(2, rawLines.length); i++) {
    if (looksLikeHeaderLine(rawLines[i])) {
      headerLines.push(rawLines[i].trim());
      startIdx = i + 1;
    } else {
      break;
    }
  }

  // Group wrapped PDF copy-paste lines into logical rows
  const groupedRows: string[] = [];
  for (let i = startIdx; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (
      groupedRows.length > 0 &&
      !startsNewTableRow(line, groupedRows[groupedRows.length - 1])
    ) {
      groupedRows[groupedRows.length - 1] =
        `${groupedRows[groupedRows.length - 1]} ${line.trim()}`;
    } else {
      groupedRows.push(line.trim());
    }
  }

  const headerBlock = headerLines.join('\n');
  const headerChars = headerBlock ? headerBlock.length + 1 : 0;
  const maxRowChars = Math.max(350, maxCharsPerChunk - headerChars);

  // Ensure no single logical row exceeds maxRowChars (e.g. a few huge lines)
  const logicalRows: string[] = [];
  for (const row of groupedRows) {
    if (row.length > maxRowChars) {
      logicalRows.push(...segmentLongTextLine(row, maxRowChars));
    } else {
      logicalRows.push(row);
    }
  }

  // If the entire input was only header lines, still process it as a single chunk
  if (logicalRows.length === 0) {
    return [
      {
        index: 0,
        totalChunks: 1,
        headerBlock,
        bodyText: '',
        fullText: headerBlock,
        rowCount: 0,
      },
    ];
  }

  const rawChunks: Array<{ rows: string[] }> = [];
  let cursor = 0;

  while (cursor < logicalRows.length) {
    const chunkRows: string[] = [];
    let currentChars = headerChars;
    let idx = cursor;

    while (idx < logicalRows.length && chunkRows.length < maxLinesPerChunk) {
      const row = logicalRows[idx];
      const addedChars = row.length + 1;
      if (chunkRows.length > 0 && currentChars + addedChars > maxCharsPerChunk) {
        break;
      }
      chunkRows.push(row);
      currentChars += addedChars;
      idx += 1;
    }

    rawChunks.push({ rows: chunkRows });

    if (idx >= logicalRows.length) {
      break;
    }

    const effectiveOverlap = Math.min(overlapLines, Math.max(0, chunkRows.length - 1));
    cursor = idx - effectiveOverlap;
  }

  const totalChunks = rawChunks.length;
  return rawChunks.map((chunk, index) => {
    const bodyText = chunk.rows.join('\n');
    const fullText = headerBlock ? `${headerBlock}\n${bodyText}` : bodyText;
    return {
      index,
      totalChunks,
      headerBlock,
      bodyText,
      fullText,
      rowCount: chunk.rows.length,
    };
  });
}

/**
 * Splits an existing chunk cleanly in half (by rows if >= 2 rows, otherwise by
 * delimiter-aware character budget with overlap) while preserving its headerBlock.
 */
export function bisectTableChunk(chunk: TableChunk): [TableChunk, TableChunk] | null {
  const body = chunk.bodyText.trim();
  if (body.length <= 200) return null;

  const rows = body
    .split('\n')
    .map((r) => r.trim())
    .filter((r) => r.length > 0);

  let leftRows: string[];
  let rightRows: string[];

  if (rows.length >= 2) {
    const mid = Math.ceil(rows.length / 2);
    leftRows = rows.slice(0, mid);
    rightRows = rows.slice(mid);
  } else {
    const halfMax = Math.max(120, Math.ceil(body.length / 2));
    const parts = splitStringByBudget(body, halfMax, Math.min(160, Math.floor(halfMax * 0.25)));
    if (parts.length < 2) {
      const mid = Math.floor(body.length / 2);
      leftRows = [body.slice(0, mid).trim()];
      rightRows = [body.slice(Math.max(0, mid - 80)).trim()];
    } else if (parts.length === 2) {
      leftRows = [parts[0]];
      rightRows = [parts[1]];
    } else {
      const midPart = Math.ceil(parts.length / 2);
      leftRows = [parts.slice(0, midPart).join(' ')];
      rightRows = [parts.slice(midPart).join(' ')];
    }
  }

  const buildHalf = (subRows: string[]): TableChunk => {
    const bodyText = subRows.join('\n');
    const fullText = chunk.headerBlock ? `${chunk.headerBlock}\n${bodyText}` : bodyText;
    return {
      index: chunk.index,
      totalChunks: chunk.totalChunks,
      headerBlock: chunk.headerBlock,
      bodyText,
      fullText,
      rowCount: subRows.length,
    };
  };

  const left = buildHalf(leftRows);
  const right = buildHalf(rightRows);
  if (!left.bodyText || !right.bodyText) return null;
  if (left.bodyText.length >= body.length && right.bodyText.length >= body.length) {
    return null;
  }

  return [left, right];
}

function normalizeKeyPart(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

/**
 * Deduplicates mutation records produced across overlapping chunk boundaries.
 */
export function deduplicateMutations(records: MutationRecord[]): MutationRecord[] {
  const seen = new Map<string, MutationRecord>();
  const ordered: MutationRecord[] = [];

  for (const rec of records) {
    const key = [
      normalizeKeyPart(rec.cDNA_change),
      normalizeKeyPart(rec.protein_change),
      normalizeKeyPart(rec.phenotype_or_type),
      String(rec.patient_or_allele_count.family_count),
      String(rec.patient_or_allele_count.allele_count),
    ].join('|');

    if (!seen.has(key)) {
      seen.set(key, rec);
      ordered.push(rec);
    } else {
      const existing = seen.get(key)!;
      if (existing.position_aa == null && rec.position_aa != null) {
        existing.position_aa = rec.position_aa;
      }
      if (existing.position_bp == null && rec.position_bp != null) {
        existing.position_bp = rec.position_bp;
      }
      if (!existing.exon && rec.exon) {
        existing.exon = rec.exon;
      }
    }
  }

  return ordered;
}
