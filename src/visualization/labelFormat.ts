export interface TruncatedFootnoteEntry {
  index: number;
  shortLabel: string;
  fullLabel: string;
}

export interface LabelTruncationResult {
  displayById: Map<string, string>;
  footnotes: TruncatedFootnoteEntry[];
}

/**
 * Shortens mutation labels longer than `maxLength` to `prefix…[N]` and collects
 * deduplicated numbered footnote entries so full names can be listed at the bottom.
 */
export function applyLabelTruncation(
  items: Array<{ id: string; fullText: string }>,
  options: { enabled: boolean; maxLength: number },
): LabelTruncationResult {
  const displayById = new Map<string, string>();
  const footnotes: TruncatedFootnoteEntry[] = [];

  if (!options.enabled) {
    for (const item of items) {
      displayById.set(item.id, item.fullText);
    }
    return { displayById, footnotes };
  }

  const maxLen = Math.max(10, Math.round(options.maxLength));
  const indexByFullText = new Map<string, TruncatedFootnoteEntry>();

  for (const item of items) {
    const text = item.fullText;
    if (text.length <= maxLen) {
      displayById.set(item.id, text);
      continue;
    }

    let entry = indexByFullText.get(text);
    if (!entry) {
      const idx = footnotes.length + 1;
      const suffix = `…[${idx}]`;
      const cutLen = Math.max(6, maxLen - suffix.length);
      const shortLabel = `${text.slice(0, cutLen).trimEnd()}${suffix}`;
      entry = {
        index: idx,
        shortLabel,
        fullLabel: text,
      };
      indexByFullText.set(text, entry);
      footnotes.push(entry);
    }

    displayById.set(item.id, entry.shortLabel);
  }

  return { displayById, footnotes };
}
