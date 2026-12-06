/** Case, spacing and punctuation are not a requirement for finding a Korean task. */
export function normalizeQuickFind(text: string) {
    return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

export function quickFindScore(query: string, label: string, aliases: string, detail: string) {
    const needle = normalizeQuickFind(query);
    if (!needle) return 0;
    const name = normalizeQuickFind(label);
    const tags = aliases.split('|').map(normalizeQuickFind);
    if (name === needle) return 7;
    if (tags.includes(needle)) return 6;
    if (name.startsWith(needle)) return 5;
    if (name.includes(needle)) return 4;
    if (tags.some(tag => tag.includes(needle))) return 3;
    const index = normalizeQuickFind(label + aliases + detail);
    if (index.includes(needle)) return 2;
    const words = query.trim().split(/\s+/).map(normalizeQuickFind).filter(Boolean);
    return words.length > 1 && words.every(word => index.includes(word)) ? 1 : -1;
}
