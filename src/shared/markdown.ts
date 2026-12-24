function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(raw: string): string | null {
  const url = raw.trim();
  if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) return url;
  return null;
}

function renderInline(text: string): string {
  // Split out code spans first so their contents are not formatted.
  const codeSpans: string[] = [];
  let escaped = escapeHtml(text).replace(/`([^`]+)`/g, (_m, code: string) => {
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000CODE${codeSpans.length - 1}\u0000`;
  });

  // Links: [label](url)
  escaped = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label: string, url: string) => {
    const decoded = url.replace(/&amp;/g, '&');
    const safe = safeUrl(decoded);
    if (!safe) return label;
    return `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // Bold + italic
  escaped = escaped.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  escaped = escaped.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  escaped = escaped.replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');
  escaped = escaped.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');
  escaped = escaped.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  escaped = escaped.replace(/\u0000CODE(\d+)\u0000/g, (_m, i: string) => codeSpans[Number(i)] ?? '');
  return escaped;
}

/**
 * A small, dependency-free Markdown-lite renderer. Input is always escaped
 * before formatting, so pasted HTML can never execute.
 */
export function renderMarkdown(markdown: string): string {
  const src = (markdown ?? '').replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  const out: string[] = [];
  let i = 0;
  let checklistIndex = 0;
  let inCode = false;
  let codeLines: string[] = [];

  const flushList = (_type: 'ul' | 'ol') => {
    // lists are handled inline below; placeholder for clarity
  };
  void flushList;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        inCode = false;
        out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLines = [];
      }
      i++;
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      i++;
      continue;
    }

    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
      out.push('<hr />');
      i++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      out.push(`<blockquote>${quoteLines.map(renderInline).join('<br />')}</blockquote>`);
      continue;
    }

    // Checklists
    if (/^\s*[-*+]\s+\[([ xX])\]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i]);
        if (!m) break;
        const checked = m[1].toLowerCase() === 'x';
        const idx = checklistIndex++;
        items.push(
          `<li class="md-check${checked ? ' is-checked' : ''}"><input type="checkbox" data-md-task="${idx}" ${
            checked ? 'checked' : ''
          } aria-label="Toggle task" /><span>${renderInline(m[2])}</span></li>`,
        );
        i++;
      }
      out.push(`<ul class="md-checklist">${items.join('')}</ul>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i]) && !/^\s*[-*+]\s+\[([ xX])\]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph: collect consecutive plain lines
    const para: string[] = [];
    while (
      i < lines.length &&
      !/^\s*$/.test(lines[i]) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*(---+|\*\*\*+|___+)\s*$/.test(lines[i]) &&
      !lines[i].trim().startsWith('```')
    ) {
      para.push(renderInline(lines[i]));
      i++;
    }
    if (para.length) out.push(`<p>${para.join('<br />')}</p>`);
  }

  if (inCode && codeLines.length) {
    out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  return out.join('\n');
}

export function toggleMarkdownChecklist(markdown: string, index: number): string {
  let current = 0;
  return markdown
    .split('\n')
    .map((line) => {
      const m = /^(\s*[-*+]\s+\[)([ xX])(\]\s+.*)$/.exec(line);
      if (!m) return line;
      const isTarget = current === index;
      current++;
      if (!isTarget) return line;
      return `${m[1]}${m[2] === ' ' ? 'x' : ' '}${m[3]}`;
    })
    .join('\n');
}

export function markdownExcerpt(markdown: string, length = 90): string {
  const plain = (markdown ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~\-\[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > length ? `${plain.slice(0, length - 1)}…` : plain;
}
