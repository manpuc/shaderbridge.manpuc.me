export type LangLine =
  | { type: 'raw'; text: string }
  | { type: 'entry'; key: string; value: string; trailingComment: string };

export interface LangDocument {
  lines: LangLine[];
  bom: boolean;
  eol: '\n' | '\r\n';
  trailingNewline: boolean;
}

// Line-preserving parser: unlike PackBridge's Map-based parseLangEntries,
// comments, blank lines and order must survive a round trip because the
// output file is handed back to the game as a complete lang file.
export function parseLang(content: string): LangDocument {
  const bom = content.startsWith('\uFEFF');
  const body = bom ? content.slice(1) : content;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const trailingNewline = body.length > 0 && (body.endsWith('\n') || body.endsWith('\r'));
  const rawLines = body.split(/\r\n|\n/);
  if (trailingNewline) rawLines.pop();

  const lines: LangLine[] = rawLines.map((line) => {
    const trimmedStart = line.trimStart();
    if (!trimmedStart || trimmedStart.startsWith('#')) return { type: 'raw', text: line };

    const eq = line.indexOf('=');
    if (eq <= 0) return { type: 'raw', text: line };

    const key = line.slice(0, eq).trim();
    if (!key) return { type: 'raw', text: line };

    let value = line.slice(eq + 1);
    let trailingComment = '';
    const commentMatch = value.match(/\t#/);
    if (commentMatch && commentMatch.index !== undefined) {
      trailingComment = value.slice(commentMatch.index);
      value = value.slice(0, commentMatch.index);
    }
    return { type: 'entry', key, value, trailingComment };
  });

  return { lines, bom, eol, trailingNewline };
}

export function langEntries(doc: LangDocument): Map<string, string> {
  const entries = new Map<string, string>();
  for (const line of doc.lines) {
    if (line.type === 'entry') entries.set(line.key, line.value);
  }
  return entries;
}

export function serializeLang(
  doc: LangDocument,
  overrides: Map<string, string> = new Map(),
): string {
  const rendered = doc.lines.map((line) => {
    if (line.type === 'raw') return line.text;
    const value = overrides.get(line.key) ?? line.value;
    return `${line.key}=${value}${line.trailingComment}`;
  });
  let out = rendered.join(doc.eol);
  if (doc.trailingNewline && rendered.length > 0) out += doc.eol;
  return (doc.bom ? '\uFEFF' : '') + out;
}
