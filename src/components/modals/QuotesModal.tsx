import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  FileUp,
  Heart,
  Pencil,
  Plus,
  Quote as QuoteIcon,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import type { Quote } from '../../shared/types';
import { ConfirmDialog, Modal, Segmented } from '../ui';

type FilterKey = 'all' | 'quote' | 'mantra' | 'favorites';

export function QuotesModal({ onClose }: { onClose: () => void }) {
  const quotes = useApp((s) => s.quotes);
  const mode = useApp((s) => s.settings.quotes.mode);
  const displayQuote = useApp((s) => s.displayQuote);
  const displayMantra = useApp((s) => s.displayMantra);
  const addQuote = useApp((s) => s.addQuote);
  const updateQuote = useApp((s) => s.updateQuote);
  const deleteQuote = useApp((s) => s.deleteQuote);
  const toggleFavoriteQuote = useApp((s) => s.toggleFavoriteQuote);
  const importQuotesText = useApp((s) => s.importQuotesText);
  const cycleQuote = useApp((s) => s.cycleQuote);
  const updateSetting = useApp((s) => s.updateSetting);
  const toast = useApp((s) => s.toast);

  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [newType, setNewType] = useState<'quote' | 'mantra'>('quote');
  const [newText, setNewText] = useState('');
  const [newAuthor, setNewAuthor] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [editAuthor, setEditAuthor] = useState('');
  const [editType, setEditType] = useState<'quote' | 'mantra'>('quote');
  const [deleteTarget, setDeleteTarget] = useState<Quote | null>(null);

  const counts = useMemo(
    () => ({
      all: quotes.length,
      quote: quotes.filter((q) => q.type === 'quote').length,
      mantra: quotes.filter((q) => q.type === 'mantra').length,
      favorites: quotes.filter((q) => q.is_favorite === 1).length,
      custom: quotes.filter((q) => q.is_custom === 1).length,
    }),
    [quotes],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotes
      .filter((item) => {
        if (filter === 'quote' || filter === 'mantra') return item.type === filter;
        if (filter === 'favorites') return item.is_favorite === 1;
        return true;
      })
      .filter((item) => !q || `${item.text} ${item.author ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) => b.is_favorite - a.is_favorite || b.is_custom - a.is_custom || a.id - b.id);
  }, [quotes, filter, search]);

  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    const text = newText.trim();
    if (!text) return;
    await addQuote(newType, text, newType === 'quote' ? newAuthor.trim() || null : null);
    setNewText('');
    setNewAuthor('');
    toast(newType === 'quote' ? 'Quote added.' : 'Mantra added.', 'success');
  };

  const submitImport = async (event: FormEvent) => {
    event.preventDefault();
    if (!importText.trim()) return;
    setImporting(true);
    try {
      const count = await importQuotesText(importText);
      if (count > 0) {
        toast(`Imported ${count} item${count === 1 ? '' : 's'}.`, 'success');
        setImportText('');
        setImportOpen(false);
      } else {
        toast('No quotes or mantras found in that text.', 'danger');
      }
    } finally {
      setImporting(false);
    }
  };

  const beginEdit = (q: Quote) => {
    setEditingId(q.id);
    setEditText(q.text);
    setEditAuthor(q.author ?? '');
    setEditType(q.type);
  };

  const saveEdit = async () => {
    if (editingId == null) return;
    const text = editText.trim();
    if (!text) return;
    await updateQuote(editingId, { text, author: editType === 'quote' ? editAuthor.trim() || null : null, type: editType });
    setEditingId(null);
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (target) await deleteQuote(target.id);
  };

  return (
    <Modal
      title="Quotes & mantras"
      subtitle="A local library shown beneath your clock — rotate daily or shuffle whenever you like"
      icon={<QuoteIcon />}
      onClose={onClose}
      size="xl"
      bodyClass="quotes-body"
      headExtra={
        <div className="row gap-8">
          <span className="chip">
            {counts.quote} quotes · {counts.mantra} mantras
          </span>
          <button type="button" className="btn btn-sm" onClick={() => void cycleQuote()} title="Show another quote or mantra now">
            <RefreshCw /> Shuffle
          </button>
        </div>
      }
    >
      <div className="qm-layout">
        {/* ------------------------- library ------------------------- */}
        <section className="qm-main">
          <div className="qm-controls">
            <div className="qm-filters" role="tablist" aria-label="Filter quotes">
              {(
                [
                  ['all', 'All', counts.all],
                  ['quote', 'Quotes', counts.quote],
                  ['mantra', 'Mantras', counts.mantra],
                  ['favorites', 'Favorites', counts.favorites],
                ] as [FilterKey, string, number][]
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`qm-filter ${filter === key ? 'is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                  <span className="qm-filter-count">{count}</span>
                </button>
              ))}
            </div>
            <div className="qm-search">
              <Search />
              <input
                className="input sm"
                placeholder="Search library…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search quotes and mantras"
              />
              {search && (
                <button type="button" className="icon-btn xs" onClick={() => setSearch('')} aria-label="Clear search">
                  <X />
                </button>
              )}
            </div>
          </div>

          <div className="qm-list scroll-y">
            {filtered.length === 0 ? (
              <div className="empty" style={{ minHeight: 240 }}>
                <QuoteIcon />
                <div className="empty-title">{quotes.length === 0 ? 'Your library is empty' : 'Nothing matches those filters'}</div>
                <div className="empty-desc">
                  {quotes.length === 0
                    ? 'Add a quote or mantra with the form on the right. Everything stays in your local database.'
                    : 'Try a different filter or search term, or add something new.'}
                </div>
              </div>
            ) : (
              filtered.map((q) =>
                editingId === q.id ? (
                  <div key={q.id} className="qm-row is-editing">
                    <div className="field">
                      <label>Type</label>
                      <Segmented<'quote' | 'mantra'>
                        value={editType}
                        label="Type"
                        options={[
                          { value: 'quote', label: 'Quote' },
                          { value: 'mantra', label: 'Mantra' },
                        ]}
                        onChange={setEditType}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor={`qm-edit-text-${q.id}`}>Text</label>
                      <textarea
                        id={`qm-edit-text-${q.id}`}
                        className="textarea"
                        rows={2}
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        maxLength={400}
                      />
                    </div>
                    {editType === 'quote' && (
                      <div className="field">
                        <label htmlFor={`qm-edit-author-${q.id}`}>Author (optional)</label>
                        <input
                          id={`qm-edit-author-${q.id}`}
                          className="input sm"
                          value={editAuthor}
                          onChange={(e) => setEditAuthor(e.target.value)}
                          maxLength={80}
                        />
                      </div>
                    )}
                    <div className="row gap-6">
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveEdit()} disabled={!editText.trim()}>
                        <Check /> Save changes
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingId(null)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div key={q.id} className={`qm-row ${q.type === 'mantra' ? 'is-mantra' : ''}`}>
                    <div className="qm-row-body">
                      <div className="qm-row-text">{q.type === 'mantra' ? q.text : `“${q.text}”`}</div>
                      <div className="qm-row-meta">
                        {q.type === 'quote' && q.author && <span className="qm-author">— {q.author}</span>}
                        <span className={`chip qm-type-chip ${q.type === 'mantra' ? 'is-mantra' : ''}`}>
                          {q.type === 'mantra' ? <Sparkles size={10} /> : <QuoteIcon size={10} />}
                          {q.type === 'mantra' ? 'Mantra' : 'Quote'}
                        </span>
                        {q.is_custom === 1 && <span className="chip">Yours</span>}
                      </div>
                    </div>
                    <div className="qm-row-actions">
                      <button
                        type="button"
                        className={`icon-btn sm ${q.is_favorite ? 'is-active' : ''}`}
                        onClick={() => void toggleFavoriteQuote(q.id)}
                        aria-label={q.is_favorite ? 'Remove from favorites' : 'Add to favorites'}
                        aria-pressed={q.is_favorite === 1}
                        data-tip={q.is_favorite ? 'Unfavorite' : 'Favorite'}
                      >
                        <Heart fill={q.is_favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn sm"
                        onClick={() => beginEdit(q)}
                        aria-label="Edit item"
                        data-tip="Edit"
                      >
                        <Pencil />
                      </button>
                      <button
                        type="button"
                        className="icon-btn sm is-danger"
                        onClick={() => setDeleteTarget(q)}
                        aria-label="Delete item"
                        data-tip="Delete"
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                ),
              )
            )}
          </div>
          <div className="qm-foot tiny muted">
            {filtered.length} of {quotes.length} shown · {counts.custom} custom
          </div>
        </section>

        {/* ------------------------- add + settings ------------------------- */}
        <aside className="qm-side scroll-y">
          <div className="qm-side-block card-inset">
            <div className="qm-side-title">On your home screen</div>
            <div className="qm-preview">
              {mode !== 'mantra' && (
                <div className="qm-preview-item">
                  <span className="qm-preview-label">Quote of the day</span>
                  <p className="qm-preview-quote">
                    {displayQuote?.type === 'quote' ? `“${displayQuote.text}”` : displayQuote ? `“${displayQuote.text}”` : 'Pick a quote to feature here.'}
                  </p>
                  {displayQuote?.author && displayQuote.type === 'quote' && <span className="qm-preview-author">— {displayQuote.author}</span>}
                </div>
              )}
              {mode !== 'quote' && (
                <div className="qm-preview-item is-mantra">
                  <span className="qm-preview-label">Mantra of the day</span>
                  <p className="qm-preview-quote">{displayMantra?.text ?? 'Pick a mantra to feature here.'}</p>
                </div>
              )}
            </div>
            <div className="field" style={{ marginTop: 10 }}>
              <label>Display mode</label>
              <Segmented<'quote' | 'mantra' | 'both'>
                value={mode}
                label="Quote display mode"
                options={[
                  { value: 'quote', label: 'Quote' },
                  { value: 'mantra', label: 'Mantra' },
                  { value: 'both', label: 'Both' },
                ]}
                onChange={(v) => void updateSetting('quotes', { mode: v })}
              />
            </div>
          </div>

          <form className="qm-side-block card-inset" onSubmit={submitAdd}>
            <div className="qm-side-title">Add to library</div>
            <Segmented<'quote' | 'mantra'>
              value={newType}
              label="New item type"
              options={[
                { value: 'quote', label: 'Quote' },
                { value: 'mantra', label: 'Mantra' },
              ]}
              onChange={setNewType}
            />
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="qm-new-text">{newType === 'quote' ? 'Quote' : 'Mantra / affirmation'}</label>
              <textarea
                id="qm-new-text"
                className="textarea"
                rows={3}
                placeholder={newType === 'quote' ? 'The words to remember…' : 'A short line to repeat to yourself…'}
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                maxLength={400}
              />
            </div>
            {newType === 'quote' && (
              <div className="field">
                <label htmlFor="qm-new-author">Author (optional)</label>
                <input
                  id="qm-new-author"
                  className="input sm"
                  placeholder="e.g. Seneca"
                  value={newAuthor}
                  onChange={(e) => setNewAuthor(e.target.value)}
                  maxLength={80}
                />
              </div>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={!newText.trim()}>
              <Plus /> Add {newType}
            </button>
          </form>

          <div className="qm-side-block card-inset">
            <button
              type="button"
              className="qm-import-toggle"
              onClick={() => setImportOpen((v) => !v)}
              aria-expanded={importOpen}
            >
              <span className="row gap-6">
                <FileUp size={14} /> Import a list
              </span>
              <span className="tiny muted">{importOpen ? 'Hide' : 'Open'}</span>
            </button>
            {importOpen && (
              <form onSubmit={submitImport} className="qm-import-form">
                <textarea
                  className="textarea mono"
                  rows={6}
                  placeholder={
                    '# Quotes\n"The best way out is always through." — Robert Frost\n\n# Mantras\nOne thing at a time.'
                  }
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  spellCheck={false}
                  aria-label="Quotes import text"
                />
                <div className="field-hint">
                  One per line. Use <code>“Quote” — Author</code> for quotes. Lines without an author or under a{' '}
                  <code># Mantras</code> heading become mantras.
                </div>
                <button type="submit" className="btn btn-sm btn-primary btn-block" disabled={!importText.trim() || importing}>
                  <FileUp /> {importing ? 'Importing…' : 'Import lines'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Delete from library?"
          message={
            <>
              “{deleteTarget.text.length > 90 ? `${deleteTarget.text.slice(0, 90)}…` : deleteTarget.text}” will be removed from your
              quotes and mantras.
            </>
          }
          confirmLabel="Delete"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </Modal>
  );
}
