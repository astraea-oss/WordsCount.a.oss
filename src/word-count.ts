export function countWordsInText(text: string): number {
  if (!text || text.trim().length === 0) return 0;

  return text
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0).length;
}
