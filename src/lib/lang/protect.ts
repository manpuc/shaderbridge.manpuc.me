export interface ProtectedValue {
  text: string;
  tokens: string[];
}

export interface RestoreResult {
  text: string;
  ok: boolean;
  missing: string[];
}

export type TranslationWarning = 'restore-failed' | 'missing-number' | 'empty-translation';

// Placeholders use letters only so the digit check in validateTranslation
// is not confused by placeholder indexes.
function placeholder(index: number): string {
  let n = index;
  let suffix = '';
  do {
    suffix = String.fromCharCode(65 + (n % 26)) + suffix;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `[[PROTECT_${suffix}]]`;
}

const PROTECT_PATTERN = /§.|https?:\/\/[^\s]+|\\n/g;

// Chrome Translator rewrites placeholder case ([[PROTECT_A]] comes back as
// [[Protect_A]] or [[protect_a]], sometimes mixed within one string), so
// restoration must match case-insensitively and tolerate stray spaces.
const PLACEHOLDER_PATTERN = /\[\[\s*PROTECT_([A-Z]+)\s*\]\]/gi;

function placeholderIndex(suffix: string): number {
  let n = 0;
  for (const ch of suffix.toUpperCase()) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
}

export function protectValue(value: string): ProtectedValue {
  const tokens: string[] = [];
  const text = value.replace(PROTECT_PATTERN, (match) => {
    const token = placeholder(tokens.length);
    tokens.push(match);
    return token;
  });
  return { text, tokens };
}

export function restoreValue(text: string, tokens: string[]): RestoreResult {
  const restored = new Set<number>();
  const out = text.replace(PLACEHOLDER_PATTERN, (match, suffix: string) => {
    const index = placeholderIndex(suffix);
    const original = tokens[index];
    if (original === undefined) return match;
    restored.add(index);
    return original;
  });
  const missing = tokens.filter((_, i) => !restored.has(i));
  return { text: out, ok: missing.length === 0, missing };
}

function numbersIn(text: string): string[] {
  const stripped = text.replace(PLACEHOLDER_PATTERN, ' ');
  return stripped.match(/\d+(?:\.\d+)?/g) ?? [];
}

export function validateTranslation(
  source: string,
  translated: string,
  restoreOk: boolean,
): TranslationWarning[] {
  const warnings: TranslationWarning[] = [];
  if (!restoreOk) warnings.push('restore-failed');
  if (source.trim() !== '' && translated.trim() === '') warnings.push('empty-translation');

  const sourceNumbers = numbersIn(protectValue(source).text);
  const translatedNumbers = numbersIn(protectValue(translated).text);
  const remaining = [...translatedNumbers];
  for (const num of sourceNumbers) {
    const idx = remaining.indexOf(num);
    if (idx === -1) {
      warnings.push('missing-number');
      break;
    }
    remaining.splice(idx, 1);
  }
  return warnings;
}
