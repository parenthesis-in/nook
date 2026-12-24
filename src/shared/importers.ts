export interface ImportTask {
  title: string;
  notes: string | null;
  priority: number;
  due_date: string | null;
  list: string | null;
  recurrence_rule: string | null;
  is_completed: number;
}

/** RFC-4180-ish CSV parser with quoted fields and embedded newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

export function parseTasksCsv(text: string): { tasks: ImportTask[]; errors: string[] } {
  const rows = parseCsv(text);
  const errors: string[] = [];
  if (!rows.length) return { tasks: [], errors: ['The file is empty.'] };
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const titleIdx = headers.findIndex((h) => ['title', 'task', 'name'].includes(h));
  if (titleIdx === -1) return { tasks: [], errors: ['Missing required "title" column.'] };
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));
  const notesIdx = idx(['notes', 'note', 'description', 'notes/description']);
  const priorityIdx = idx(['priority']);
  const dueIdx = idx(['due_date', 'due', 'due date']);
  const listIdx = idx(['list', 'list_name', 'project']);
  const recurrenceIdx = idx(['recurrence_rule', 'recurrence', 'repeat']);
  const completedIdx = idx(['is_completed', 'completed', 'done']);

  const tasks: ImportTask[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const title = (cols[titleIdx] ?? '').trim();
    if (!title) {
      errors.push(`Row ${r + 1}: missing title, skipped.`);
      continue;
    }
    let priority = 0;
    if (priorityIdx >= 0) {
      const raw = (cols[priorityIdx] ?? '').trim().toLowerCase();
      if (raw === 'high' || raw === '3') priority = 3;
      else if (raw === 'medium' || raw === 'med' || raw === '2') priority = 2;
      else if (raw === 'low' || raw === '1') priority = 1;
    }
    let due: string | null = null;
    if (dueIdx >= 0) {
      const raw = (cols[dueIdx] ?? '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) due = raw;
      else if (raw) {
        const parsed = new Date(raw);
        if (!Number.isNaN(parsed.getTime())) {
          due = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
            parsed.getDate(),
          ).padStart(2, '0')}`;
        }
      }
    }
    let recurrence: string | null = null;
    if (recurrenceIdx >= 0) {
      const raw = (cols[recurrenceIdx] ?? '').trim().toLowerCase();
      if (['daily', 'weekly', 'weekdays'].includes(raw)) recurrence = raw;
    }
    let completed = 0;
    if (completedIdx >= 0) {
      const raw = (cols[completedIdx] ?? '').trim().toLowerCase();
      if (['1', 'true', 'yes', 'done', 'x'].includes(raw)) completed = 1;
    }
    tasks.push({
      title,
      notes: notesIdx >= 0 ? (cols[notesIdx] ?? '').trim() || null : null,
      priority,
      due_date: due,
      list: listIdx >= 0 ? (cols[listIdx] ?? '').trim() || null : null,
      recurrence_rule: recurrence,
      is_completed: completed,
    });
  }
  return { tasks, errors };
}

export interface ImportQuote {
  type: 'quote' | 'mantra';
  text: string;
  author: string | null;
}

/** Parses a simple Markdown/text list of quotes or mantras. */
export function parseQuotesText(text: string): ImportQuote[] {
  const result: ImportQuote[] = [];
  let mode: 'quote' | 'mantra' = 'quote';
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    let line = rawLine.trim();
    if (!line) continue;
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    if (heading) {
      const h = heading[1].toLowerCase();
      if (h.includes('mantra') || h.includes('affirmation')) mode = 'mantra';
      else if (h.includes('quote')) mode = 'quote';
      continue;
    }
    line = line.replace(/^>\s?/, '').replace(/^[-*+]\s+/, '').trim();
    const item: ImportQuote = { type: mode, text: line, author: null };

    // "Quote text" — Author
    const quoted = /^["“](.+?)["”]\s*(?:[—–-]{1,2}|by)\s*(.+)$/.exec(line);
    if (quoted) {
      item.text = quoted[1].trim();
      item.author = quoted[2].trim();
      item.type = 'quote';
    } else {
      const dashed = /^(.+?)\s+[—–]{1,2}\s+(.+)$/.exec(line.replace(/^["“]|["”]$/g, ''));
      if (dashed) {
        item.text = dashed[1].replace(/^["“]|["”]$/g, '').trim();
        item.author = dashed[2].replace(/^["“]|["”]$/g, '').trim();
        item.type = 'quote';
      } else {
        item.text = line.replace(/^["“]|["”]$/g, '').trim();
        if (mode === 'quote') item.type = 'mantra'; // A quote without an author becomes a mantra.
      }
    }
    if (item.text) result.push(item);
  }
  return result;
}

/** Builds a safe FTS5 MATCH expression from free text. */
export function buildFtsQuery(input: string): string | null {
  const cleaned = input.replace(/^>\s*/, '').trim();
  if (!cleaned) return null;
  const tokens = cleaned
    .split(/[^\p{L}\p{N}]+/u)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (!tokens.length) return null;
  return tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' AND ');
}

/** Splits an FTS snippet containing <mark> tags into safe renderable parts. */
export function splitSnippet(snippet: string): { text: string; mark: boolean }[] {
  const parts: { text: string; mark: boolean }[] = [];
  const regex = /<mark>([\s\S]*?)<\/mark>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(snippet))) {
    if (m.index > last) parts.push({ text: snippet.slice(last, m.index), mark: false });
    parts.push({ text: m[1], mark: true });
    last = m.index + m[0].length;
  }
  if (last < snippet.length) parts.push({ text: snippet.slice(last), mark: false });
  return parts;
}
