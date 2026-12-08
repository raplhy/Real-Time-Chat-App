const CONTROL_CHARS_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const EXCESS_NEWLINES_RE = /\n{4,}/g;

export function sanitizeText(raw: string, opts: { allowNewlines: boolean }): string {
  const normalized = raw.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS_RE, '');

  const formatted = opts.allowNewlines
    ? normalized.replace(EXCESS_NEWLINES_RE, '\n\n\n')
    : normalized.replace(/\n/g, ' ');

  return formatted.trim();
}
