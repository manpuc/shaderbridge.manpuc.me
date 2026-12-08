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
  let out = text;
  const missing: string[] = [];
  tokens.forEach((original, i) => {
    const token = placeholder(i);
    if (out.includes(token)) {
      out = out.replace(token, original);
    } else {
      missing.push(original);
    }
  });
  return { text: out, ok: missing.length === 0, missing };
}

function numbersIn(text: string, tokens: string[]): string[] {
  let stripped = text;
  tokens.forEach((_, i) => {
    stripped = stripped.split(placeholder(i)).join(' ');
  });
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

  const { tokens } = protectValue(source);
  const sourceNumbers = numbersIn(protectValue(source).text, tokens);
  const translatedNumbers = numbersIn(translated, tokens);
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
