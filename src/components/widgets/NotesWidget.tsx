import { useEffect, useRef, useState } from 'react';
import { History, Maximize2, NotebookPen, Plus } from 'lucide-react';
import { useApp } from '../../app/store';
import { markdownExcerpt } from '../../shared/markdown';
import type { Note } from '../../shared/types';

export function NotesWidget() {
  const notes = useApp((s) => s.notes);
  const activeNoteId = useApp((s) => s.activeNoteId);
  const createNote = useApp((s) => s.createNote);
  const setActiveNote = useApp((s) => s.setActiveNote);
  const setModal = useApp((s) => s.setModal);

  const active = notes.find((n) => n.id === activeNoteId) ?? notes[0] ?? null;

  return (
    <section className="widget glass" aria-label="Scratchpad" data-widget="notes">
      <div className="widget-head">
        <span className="widget-icon">
          <NotebookPen />
        </span>
        <div className="grow">
          <div className="widget-title">Scratchpad</div>
          <div className="widget-sub">{active ? markdownExcerpt(active.body_md, 42) || 'Empty note' : 'Quick capture into a note'}</div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => void createNote()}
          aria-label="New note"
          data-tip="New note"
        >
          <Plus />
        </button>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('notes')}
          aria-label="Open all notes"
          data-tip="All notes & history"
        >
          <Maximize2 />
        </button>
      </div>

      {active ? (
        <NotesScratch key={active.id} note={active} />
      ) : (
        <div className="widget-empty">
          <NotebookPen />
          A quiet place for loose thoughts.
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => void createNote()}
            >
              <Plus /> Start a note
            </button>
          </div>
        </div>
      )}

      {notes.length > 1 && (
        <div className="scratch-note-switch no-scrollbar" aria-label="Recent notes">
          {notes.slice(0, 6).map((n) => (
            <button
              key={n.id}
              type="button"
              className={`chip ${n.id === active?.id ? 'accent' : ''}`}
              onClick={() => void setActiveNote(n.id)}
              title={n.title || markdownExcerpt(n.body_md, 60) || 'Untitled'}
              style={{ maxWidth: 130 }}
            >
              <span className="truncate">{n.title || markdownExcerpt(n.body_md, 22) || 'Untitled'}</span>
            </button>
          ))}
        </div>
      )}

      <div className="widget-foot">
        <span className="row" style={{ gap: 5 }}>
          <History size={12} /> Markdown-lite
        </span>
        <button type="button" className="link-btn" onClick={() => setModal('notes')}>
          Open notes <Maximize2 size={11} />
        </button>
      </div>
    </section>
  );
}

function NotesScratch({ note }: { note: Note }) {
  const saveNote = useApp((s) => s.saveNote);
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body_md);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const pendingRef = useRef<{ title: string; body_md: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep local drafts in step with external edits (restore, sync from another tab).
  useEffect(() => {
    if (pendingRef.current) return;
    setTitle(note.title);
    setBody(note.body_md);
  }, [note.title, note.body_md]);

  const flush = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    setStatus('saving');
    void saveNote(note.id, pending).then(() => setStatus('saved'));
  };

  const schedule = (nextTitle: string, nextBody: string) => {
    pendingRef.current = { title: nextTitle, body_md: nextBody };
    setStatus('saving');
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 700);
  };

  useEffect(() => {
    return () => {
      // Flush pending edits when the widget unmounts.
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const pending = pendingRef.current;
      if (pending) {
        pendingRef.current = null;
        void saveNote(note.id, pending);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  return (
    <div className="scratch-wrap">
      <input
        className="scratch-title-input"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          schedule(e.target.value, body);
        }}
        onBlur={flush}
        placeholder="Untitled note"
        aria-label="Note title"
        maxLength={160}
      />
      <textarea
        className="scratch-textarea"
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          schedule(title, e.target.value);
        }}
        onBlur={flush}
        placeholder="A thought, a quote, a plan — Markdown works."
        aria-label="Note body"
        spellCheck
      />
      <div className="scratch-meta">
        <span className="scratch-saved">
          {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved locally' : `${body.length} chars`}
        </span>
      </div>
    </div>
  );
}
