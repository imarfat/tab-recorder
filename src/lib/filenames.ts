import type { Recording, Settings } from './types';
export function sanitize(
  value: string,
  maxLength = 140,
  maxBytes = 180,
): string {
  // Windows filenames cannot contain control characters.
  const normalized = value
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let clean = '';
  const encoder = new TextEncoder();
  // Leave room for the timestamp and extension on byte-limited filesystems too.
  for (const character of normalized) {
    if (
      clean.length + character.length > maxLength ||
      encoder.encode(clean + character).length > maxBytes
    )
      break;
    clean += character;
  }
  clean = clean.replace(/[. ]+$/g, '');
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(clean)
    ? `_${clean}`
    : clean || 'Tab Recording';
}
export function filename(r: Recording, settings: Settings): string {
  const d = new Date(r.createdAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}-${p(d.getMinutes())}`;
  return `${sanitize(settings.includeTitle && r.tabTitle ? `Tab Recorder - ${r.tabTitle}` : 'Tab Recording', 110, 150)} - ${stamp}.webm`;
}
export function exportFilename(input: string): string {
  return `${sanitize(input.replace(/\.webm$/i, ''))}.webm`;
}
