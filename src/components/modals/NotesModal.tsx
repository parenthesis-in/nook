import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  History,
  NotebookPen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { UI_EVENTS, onUi } from '../../app/uiBus';
import { formatDateTime, relativeTime } from '../../shared/date';
import { markdownExcerpt, renderMarkdown, toggleMarkdownChecklist } from '../../shared/markdown';
import type { Note } from '../../shared/types';
import { ConfirmDialog, Modal, Segmented } from '../ui';

type EditorMode = 'write' | 'preview';

export function NotesModal({ onClose }: { onClose: () => void }) {
  const notes = useApp((s) => s.notes);
  const activeNoteId = useApp((s) => s.activeNoteId);
  const noteRevisions = useApp((s) => s.noteRevisions);
  const createNote = useApp((s) => s.createNote);
  const saveNote = useApp((s) => s.saveNote);
  const deleteNote = useApp((s) => s.deleteNote);
  const togglePinNote = useApp((s) => s.togglePinNote);
  const setActiveNote = useApp((s) => s.setActiveNote);
  const loadRevisions = useApp((s) => s.loadRevisions);
  const restoreRevision = useApp((s) => s.restoreRevision);
  const deleteRevision = useApp((s) => s.deleteRevision);

  const activeId = activeNoteId != null && notes.some((n) => n.id === activeNoteId) ? activeNoteId : notes[0]?.id ?? null;

  const [filter, setFilter] = useState('');
  const [mode, setMode] = useState<EditorMode>('write');
  // On small screens the history pane overlays the editor, so keep it closed until asked for.
  const [showHistory, setShowHistory] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 860));
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);
  const [revisionTarget, setRevisionTarget] = useState<{ id: number; title: string } | null>(null);
  const [syncToken, setSyncToken] = useState(0);

  const draftRef = useRef<{ id: number | null; title: string; body_md: string }>({ id: null, title: '', body_md: '' });
  const dirtyRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const d = draftRef.current;
    if (!dirtyRef.current || d.id == null) return;
    dirtyRef.current = false;
    const st = useApp.getState();
    const note = st.notes.find((n) => n.id === d.id);
    if (!note) return;
    if (note.title === d.title && note.body_md === d.body_md) {
      setSaveState('idle');
      return;
    }
    setSaveState('saving');
    void st.saveNote(d.id, { title: d.title, body_md: d.body_md }).then(() => {
      if (!dirtyRef.current) setSaveState('saved');
    });
  }, []);

  // Switch active note: flush the previous one, then load the new draft.
  useEffect(() => {
    flush();
    const note = useApp.getState().notes.find((n) => n.id === activeId) ?? notes.find((n) => n.id === activeId) ?? null;
    draftRef.current = { id: activeId, title: note?.title ?? '', body_md: note?.body_md ?? '' };
    dirtyRef.current = false;
    setDraftTitle(note?.title ?? '');
    setDraftBody(note?.body_md ?? '');
    setSaveState('idle');
    if (activeId != null) {
      if (useApp.getState().activeNoteId !== activeId) void setActiveNote(activeId);
      else if (syncToken > 0) void loadRevisions(activeId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, syncToken]);

  // Flush on unmount.
  useEffect(() => {
    return () => {
      flush();
    };
  }, [flush]);

  useEffect(() => {
    const off = onUi<number>(UI_EVENTS.openNote, (id) => {
      if (id != null) void setActiveNote(id);
    });
    return off;
  }, [setActiveNote]);

  // Keyboard shortcut: Cmd/Ctrl+S saves immediately.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        flush();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flush]);

  const scheduleSave = (nextTitle: string, nextBody: string) => {
    const id = draftRef.current.id;
    if (id == null) return;
    draftRef.current = { id, title: nextTitle, body_md: nextBody };
    dirtyRef.current = true;
    setSaveState('saving');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 700);
  };

  const onTitleChange = (value: string) => {
    setDraftTitle(value);
    scheduleSave(value, draftRef.current.body_md);
  };
  const onBodyChange = (value: string) => {
    setDraftBody(value);
    scheduleSave(draftRef.current.title, value);
  };

  const activeNote = activeId != null ? notes.find((n) => n.id === activeId) ?? null : null;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const sorted = [...notes].sort((a, b) => b.is_pinned - a.is_pinned || b.updated_at - a.updated_at || b.id - a.id);
    if (!q) return sorted;
    return sorted.filter((n) => `${n.title} ${n.body_md}`.toLowerCase().includes(q));
  }, [notes, filter]);

  const activeRevisions = useMemo(
    () => noteRevisions.filter((r) => r.note_id === activeId).sort((a, b) => b.created_at - a.created_at || b.id - a.id),
    [noteRevisions, activeId],
  );

  const previewHtml = useMemo(() => renderMarkdown(draftBody), [draftBody]);

  const handleNewNote = async () => {
    flush();
    await createNote();
    setMode('write');
    setTimeout(() => bodyRef.current?.focus(), 60);
  };

  const handleSelect = (id: number) => {
    if (id === activeId) return;
    flush();
    void setActiveNote(id);
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    if (draftRef.current.id === target.id) {
      dirtyRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    }
    await deleteNote(target.id);
  };

  const handleRestore = async () => {
    const target = revisionTarget;
    setRevisionTarget(null);
    if (!target || activeId == null) return;
    dirtyRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    await restoreRevision(activeId, target.id);
    setSyncToken((n) => n + 1);
  };

  const onPreviewClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.dataset.mdTask != null) {
      event.preventDefault();
      const idx = Number(target.dataset.mdTask);
      const next = toggleMarkdownChecklist(draftRef.current.body_md, idx);
      onBodyChange(next);
    }
  };

  const wordCount = draftBody.trim() ? draftBody.trim().split(/\s+/).length : 0;

  return (
    <Modal
      title="Notes"
      subtitle="Markdown-lite notes with local full-text search and revision history"
      icon={<NotebookPen />}
      onClose={() => {
        flush();
        onClose();
      }}
      size="full"
      bodyClass="notes-body"
      headExtra={
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleNewNote()}>
          <Plus /> New note
        </button>
      }
    >
      <div className={`nm-layout ${showHistory ? 'with-history' : ''}`}>
        {/* ---------------- notes list ---------------- */}
        <aside className="nm-side">
          <div className="nm-search">
            <Search />
            <input
              className="input sm"
              placeholder="Filter notes…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              aria-label="Filter notes"
            />
            {filter && (
              <button type="button" className="icon-btn xs" onClick={() => setFilter('')} aria-label="Clear filter">
                <X />
              </button>
            )}
          </div>
          <div className="nm-list scroll-y">
            {filtered.length === 0 ? (
              <div className="nm-list-empty">
                {notes.length === 0 ? 'No notes yet. Start one — it saves as you type.' : 'No notes match that filter.'}
              </div>
            ) : (
              filtered.map((n) => (
                <div key={n.id} className={`nm-list-item ${n.id === activeId ? 'is-active' : ''}`}>
                  <button type="button" className="nm-list-main" onClick={() => handleSelect(n.id)}>
                    <span className="nm-list-title truncate">
                      {n.is_pinned === 1 && <Pin size={11} className="nm-pin" />}
                      {n.title.trim() || markdownExcerpt(n.body_md, 28) || 'Untitled note'}
                    </span>
                    <span className="nm-list-excerpt truncate">{markdownExcerpt(n.body_md, 54) || 'Empty note'}</span>
                    <span className="nm-list-time">{relativeTime(n.updated_at)}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn xs is-danger nm-list-del"
                    onClick={() => setDeleteTarget(n)}
                    aria-label={`Delete note ${n.title || 'Untitled'}`}
                    data-tip="Delete note"
                  >
                    <Trash2 />
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="nm-side-foot">
            <span>
              {notes.length} note{notes.length === 1 ? '' : 's'}
            </span>
            <span>·</span>
            <span>{notes.filter((n) => n.is_pinned === 1).length} pinned</span>
          </div>
        </aside>

        {/* ---------------- editor ---------------- */}
        <section className="nm-editor">
          {activeNote ? (
            <>
              <div className="nm-editor-head">
                <input
                  className="nm-title-input"
                  value={draftTitle}
                  onChange={(e) => onTitleChange(e.target.value)}
                  onBlur={flush}
                  placeholder="Untitled note"
                  maxLength={160}
                  aria-label="Note title"
                />
                <div className="nm-editor-tools">
                  <span className={`nm-save-state ${saveState}`}>
                    {saveState === 'saving' ? (
                      <>
                        <span className="spinner-dot" style={{ width: 11, height: 11 }} /> Saving…
                      </>
                    ) : saveState === 'saved' ? (
                      <>
                        <Check size={12} /> Saved locally
                      </>
                    ) : (
                      <>
                        <Clock size={12} /> Edited {relativeTime(activeNote.updated_at)}
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className={`icon-btn sm ${activeNote.is_pinned ? 'is-active' : ''}`}
                    onClick={() => void togglePinNote(activeNote.id)}
                    aria-label={activeNote.is_pinned ? 'Unpin note' : 'Pin note'}
                    aria-pressed={activeNote.is_pinned === 1}
                    data-tip={activeNote.is_pinned ? 'Unpin' : 'Pin to top'}
                  >
                    {activeNote.is_pinned ? <PinOff /> : <Pin />}
                  </button>
                  <button
                    type="button"
                    className={`icon-btn sm ${showHistory ? 'is-active' : ''}`}
                    onClick={() => setShowHistory((v) => !v)}
                    aria-label="Toggle revision history"
                    aria-pressed={showHistory}
                    data-tip="Revision history"
                  >
                    <History />
                  </button>
                </div>
              </div>

              <div className="nm-mode-bar">
                <Segmented<EditorMode>
                  value={mode}
                  label="Editor mode"
                  options={[
                    { value: 'write', label: 'Write', icon: <Pencil /> },
                    { value: 'preview', label: 'Preview', icon: <Eye /> },
                  ]}
                  onChange={setMode}
                />
                <span className="tiny muted nm-counts">
                  {wordCount} word{wordCount === 1 ? '' : 's'} · {draftBody.length} chars
                </span>
              </div>

              {mode === 'write' ? (
                <textarea
                  ref={bodyRef}
                  className="nm-body-input scroll-y"
                  value={draftBody}
                  onChange={(e) => onBodyChange(e.target.value)}
                  onBlur={flush}
                  placeholder={'Start writing…\n\n# Heading\n**bold**, *italic*, `code`, [link](https://example.com)\n- [ ] checklist item\n> quote'}
                  aria-label="Note body"
                  spellCheck
                />
              ) : (
                <div className="nm-preview scroll-y" onClick={onPreviewClick}>
                  {draftBody.trim() ? (
                    <div className="md-preview" dangerouslySetInnerHTML={{ __html: previewHtml }} />
                  ) : (
                    <div className="nm-preview-empty">
                      Nothing to preview yet. Switch to <strong>Write</strong> and start typing — headings, lists, checklists,
                      quotes, code, links, bold and italic are supported.
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="empty nm-no-note">
              <NotebookPen />
              <div className="empty-title">A quiet page, ready when you are</div>
              <div className="empty-desc">
                Notes are stored in your local SQLite database with full-text search and automatic revision history. Nothing
                leaves this device.
              </div>
              <button type="button" className="btn btn-primary" onClick={() => void handleNewNote()}>
                <Plus /> Start your first note
              </button>
            </div>
          )}
        </section>

        {/* ---------------- revisions ---------------- */}
        {showHistory && (
          <aside className="nm-history">
            <div className="nm-history-head">
              <span className="eyebrow">History</span>
              <div className="row gap-6">
                <span className="tiny muted">{activeRevisions.length} saved</span>
                <button
                  type="button"
                  className="icon-btn xs"
                  onClick={() => setShowHistory(false)}
                  aria-label="Close revision history"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
            <div className="nm-history-list scroll-y">
              {activeRevisions.length === 0 ? (
                <div className="nm-history-empty">
                  Earlier versions appear here automatically as you edit. Up to 25 are kept per note.
                </div>
              ) : (
                activeRevisions.map((rev) => (
                  <div key={rev.id} className="nm-rev">
                    <div className="nm-rev-time">{formatDateTime(rev.created_at)}</div>
                    <div className="nm-rev-title truncate">{rev.title.trim() || 'Untitled'}</div>
                    <div className="nm-rev-excerpt clamp-2">{markdownExcerpt(rev.body_md, 110) || 'Empty note'}</div>
                    <div className="nm-rev-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setRevisionTarget({ id: rev.id, title: rev.title || 'Untitled' })}
                        disabled={activeNote == null}
                      >
                        <Undo2 /> Restore
                      </button>
                      <button
                        type="button"
                        className="icon-btn xs is-danger"
                        onClick={() => void deleteRevision(rev.id)}
                        aria-label="Delete this revision"
                        data-tip="Delete version"
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="nm-history-foot">Revisions are only saved locally and never synced anywhere.</div>
          </aside>
        )}
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Delete this note?"
          message={
            <>
              “{deleteTarget.title.trim() || markdownExcerpt(deleteTarget.body_md, 30) || 'Untitled'}” and its revision history will be
              permanently removed from this device.
            </>
          }
          confirmLabel="Delete note"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleDelete()}
        />
      )}

      {revisionTarget && (
        <ConfirmDialog
          title="Restore this version?"
          message={
            <>
              The note will be replaced with the version from <strong>{revisionTarget.title}</strong>. Your current text is first saved
              into history so nothing is lost.
            </>
          }
          confirmLabel="Restore version"
          onCancel={() => setRevisionTarget(null)}
          onConfirm={() => void handleRestore()}
        />
      )}
    </Modal>
  );
}
