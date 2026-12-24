import type { StateCreator } from 'zustand';
import type { Countdown, Note, NoteRevision, Quote } from '../../shared/types';
import { db } from '../rpc';
import { notifySync, persistNow, schedulePersist } from './helpers';
import type { AppStore, NotesSlice } from './types';

const REVISION_THROTTLE_MS = 90_000;
const MAX_REVISIONS = 25;

function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => b.is_pinned - a.is_pinned || b.updated_at - a.updated_at || b.id - a.id);
}

function sortCountdowns(list: Countdown[]): Countdown[] {
  return [...list].sort((a, b) => b.is_pinned - a.is_pinned || a.target_at - b.target_at || a.id - b.id);
}

export const createNotesSlice: StateCreator<AppStore, [], [], NotesSlice> = (set, get) => ({
  /* ---------------------------- notes ---------------------------- */

  createNote: async (initial) => {
    const now = Date.now();
    const title = initial?.title ?? '';
    const body = initial?.body_md ?? '';
    try {
      const res = await db.run('INSERT INTO notes (title, body_md, is_pinned, created_at, updated_at) VALUES (?, ?, 0, ?, ?)', [
        title,
        body,
        now,
        now,
      ]);
      const note: Note = {
        id: res.lastInsertRowid,
        title,
        body_md: body,
        is_pinned: 0,
        created_at: now,
        updated_at: now,
      };
      set({ notes: sortNotes([note, ...get().notes]) });
      await get().setActiveNote(note.id);
      persistNow(get);
      notifySync('notes');
      return note.id;
    } catch (err: any) {
      get().toast(`Could not create note: ${String(err?.message ?? err)}`, 'danger');
      return null;
    }
  },

  saveNote: async (id, patch, opts) => {
    const state = get();
    const prev = state.notes.find((n) => n.id === id);
    if (!prev) return;
    const nextTitle = patch.title !== undefined ? patch.title : prev.title;
    const nextBody = patch.body_md !== undefined ? patch.body_md : prev.body_md;
    if (nextTitle === prev.title && nextBody === prev.body_md) return;
    const now = Date.now();
    const touchRevision = opts?.touchRevision !== false;
    const ops: { sql: string; params?: unknown[] }[] = [];
    let addedRevision = false;

    if (touchRevision && (prev.title.trim() || prev.body_md.trim())) {
      const revs = state.noteRevisions.filter((r) => r.note_id === id);
      const last = revs[0] ?? null;
      const lastAny = last ?? (await db.query<NoteRevision>('SELECT * FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC, id DESC LIMIT 1', [id]))[0] ?? null;
      const changedSinceLast = !lastAny || lastAny.title !== prev.title || lastAny.body_md !== prev.body_md;
      const oldEnough = !lastAny || now - lastAny.created_at > REVISION_THROTTLE_MS;
      if (changedSinceLast && oldEnough) {
        ops.push({
          sql: 'INSERT INTO note_revisions (note_id, title, body_md, created_at) VALUES (?, ?, ?, ?)',
          params: [id, prev.title, prev.body_md, now],
        });
        addedRevision = true;
      }
    }
    ops.push({
      sql: 'UPDATE notes SET title = ?, body_md = ?, updated_at = ? WHERE id = ?',
      params: [nextTitle, nextBody, now, id],
    });
    ops.push({
      sql: `DELETE FROM note_revisions WHERE note_id = ? AND id NOT IN (
              SELECT id FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC, id DESC LIMIT ${MAX_REVISIONS}
            )`,
      params: [id, id],
    });

    try {
      await db.batch(ops);
    } catch (err: any) {
      get().toast(`Could not save note: ${String(err?.message ?? err)}`, 'danger');
      return;
    }
    const updated: Note = { ...prev, title: nextTitle, body_md: nextBody, updated_at: now };
    set({ notes: sortNotes(get().notes.map((n) => (n.id === id ? updated : n))) });
    if (get().activeNoteId === id && (addedRevision || patch.body_md !== undefined || patch.title !== undefined)) {
      await get().loadRevisions(id);
    }
    schedulePersist(get);
    notifySync('notes');
  },

  deleteNote: async (id) => {
    const state = get();
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    await db.run('DELETE FROM notes WHERE id = ?', [id]);
    const remaining = state.notes.filter((n) => n.id !== id);
    set({ notes: remaining });
    if (state.activeNoteId === id) {
      await get().setActiveNote(remaining[0]?.id ?? null);
    }
    persistNow(get);
    notifySync('notes');
  },

  togglePinNote: async (id) => {
    const note = get().notes.find((n) => n.id === id);
    if (!note) return;
    const next = note.is_pinned ? 0 : 1;
    await db.run('UPDATE notes SET is_pinned = ? WHERE id = ?', [next, id]);
    set({ notes: sortNotes(get().notes.map((n) => (n.id === id ? { ...n, is_pinned: next } : n))) });
    persistNow(get);
    notifySync('notes');
  },

  loadRevisions: async (noteId) => {
    try {
      const rows = await db.query<NoteRevision>(
        'SELECT * FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC, id DESC LIMIT ?',
        [noteId, MAX_REVISIONS],
      );
      if (get().activeNoteId === noteId) set({ noteRevisions: rows });
    } catch (err) {
      console.warn('[nook] loadRevisions failed', err);
    }
  },

  restoreRevision: async (noteId, revisionId) => {
    const state = get();
    const rev = state.noteRevisions.find((r) => r.id === revisionId);
    const note = state.notes.find((n) => n.id === noteId);
    if (!rev || !note) return;
    const now = Date.now();
    await db.batch([
      {
        sql: 'INSERT INTO note_revisions (note_id, title, body_md, created_at) VALUES (?, ?, ?, ?)',
        params: [noteId, note.title, note.body_md, now],
      },
      { sql: 'UPDATE notes SET title = ?, body_md = ?, updated_at = ? WHERE id = ?', params: [rev.title, rev.body_md, now, noteId] },
      {
        sql: `DELETE FROM note_revisions WHERE note_id = ? AND id NOT IN (
                SELECT id FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC, id DESC LIMIT ${MAX_REVISIONS}
              )`,
        params: [noteId, noteId],
      },
    ]);
    set({
      notes: sortNotes(get().notes.map((n) => (n.id === noteId ? { ...n, title: rev.title, body_md: rev.body_md, updated_at: now } : n))),
    });
    await get().loadRevisions(noteId);
    persistNow(get);
    notifySync('notes');
    get().toast('Earlier version restored. The replaced text was saved to history.');
  },

  deleteRevision: async (revisionId) => {
    const rev = get().noteRevisions.find((r) => r.id === revisionId);
    if (!rev) return;
    await db.run('DELETE FROM note_revisions WHERE id = ?', [revisionId]);
    set({ noteRevisions: get().noteRevisions.filter((r) => r.id !== revisionId) });
  },

  /* -------------------------- countdowns ------------------------- */

  addCountdown: async (input) => {
    const title = input.title.trim();
    if (!title) return;
    const now = Date.now();
    const res = await db.run(
      'INSERT INTO countdowns (title, target_at, display_mode, is_pinned, created_at) VALUES (?, ?, ?, ?, ?)',
      [title, input.targetAt, input.mode, input.pinned ? 1 : 0, now],
    );
    const item: Countdown = {
      id: res.lastInsertRowid,
      title,
      target_at: input.targetAt,
      display_mode: input.mode,
      is_pinned: input.pinned ? 1 : 0,
      created_at: now,
    };
    set({ countdowns: sortCountdowns([...get().countdowns, item]) });
    persistNow(get);
    notifySync('countdowns');
  },

  updateCountdown: async (id, patch) => {
    const item = get().countdowns.find((c) => c.id === id);
    if (!item) return;
    const clean: Record<string, unknown> = {};
    if (patch.title !== undefined && patch.title.trim() && patch.title.trim() !== item.title) clean.title = patch.title.trim();
    if (patch.target_at !== undefined && patch.target_at !== item.target_at) clean.target_at = patch.target_at;
    if (patch.display_mode !== undefined && patch.display_mode !== item.display_mode) clean.display_mode = patch.display_mode;
    if (patch.is_pinned !== undefined && patch.is_pinned !== item.is_pinned) clean.is_pinned = patch.is_pinned;
    const keys = Object.keys(clean);
    if (!keys.length) return;
    set({ countdowns: sortCountdowns(get().countdowns.map((c) => (c.id === id ? { ...c, ...(clean as Partial<Countdown>) } : c))) });
    await db.run(`UPDATE countdowns SET ${keys.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => clean[k]),
      id,
    ]);
    persistNow(get);
    notifySync('countdowns');
  },

  deleteCountdown: async (id) => {
    await db.run('DELETE FROM countdowns WHERE id = ?', [id]);
    set({ countdowns: get().countdowns.filter((c) => c.id !== id) });
    persistNow(get);
    notifySync('countdowns');
  },

  togglePinCountdown: async (id) => {
    const item = get().countdowns.find((c) => c.id === id);
    if (!item) return;
    const next = item.is_pinned ? 0 : 1;
    await db.run('UPDATE countdowns SET is_pinned = ? WHERE id = ?', [next, id]);
    set({ countdowns: sortCountdowns(get().countdowns.map((c) => (c.id === id ? { ...c, is_pinned: next } : c))) });
    persistNow(get);
    notifySync('countdowns');
  },

  /* ---------------------------- quotes --------------------------- */

  addQuote: async (type, text, author) => {
    const cleanText = text.trim().replace(/^["“]|["”]$/g, '').trim();
    if (!cleanText) return;
    const cleanAuthor = author?.trim() ? author.trim() : null;
    const now = Date.now();
    const res = await db.run(
      'INSERT INTO quotes (type, text, author, is_custom, is_favorite, created_at) VALUES (?, ?, ?, 1, 0, ?)',
      [type, cleanText, type === 'mantra' ? null : cleanAuthor, now],
    );
    const q: Quote = {
      id: res.lastInsertRowid,
      type,
      text: cleanText,
      author: type === 'mantra' ? null : cleanAuthor,
      is_custom: 1,
      is_favorite: 0,
      created_at: now,
    };
    set({ quotes: [...get().quotes, q] });
    await get().ensureQuote(false);
    persistNow(get);
    notifySync('quotes');
  },

  updateQuote: async (id, patch) => {
    const q = get().quotes.find((x) => x.id === id);
    if (!q) return;
    const clean: Record<string, unknown> = {};
    if (patch.text !== undefined) {
      const t = patch.text.trim();
      if (t && t !== q.text) clean.text = t;
    }
    if (patch.author !== undefined) {
      const a = patch.author?.trim() ? patch.author.trim() : null;
      if (a !== q.author) clean.author = a;
    }
    if (patch.type !== undefined && patch.type !== q.type) {
      clean.type = patch.type;
      if (patch.type === 'mantra') clean.author = null;
    }
    const keys = Object.keys(clean);
    if (!keys.length) return;
    set({ quotes: get().quotes.map((x) => (x.id === id ? { ...x, ...(clean as Partial<Quote>) } : x)) });
    await db.run(`UPDATE quotes SET ${keys.map((k) => `"${k}" = ?`).join(', ')} WHERE id = ?`, [
      ...keys.map((k) => clean[k]),
      id,
    ]);
    await get().ensureQuote(false);
    persistNow(get);
    notifySync('quotes');
  },

  deleteQuote: async (id) => {
    await db.run('DELETE FROM quotes WHERE id = ?', [id]);
    set({ quotes: get().quotes.filter((q) => q.id !== id) });
    await get().ensureQuote(false);
    persistNow(get);
    notifySync('quotes');
  },

  toggleFavoriteQuote: async (id) => {
    const q = get().quotes.find((x) => x.id === id);
    if (!q) return;
    const next = q.is_favorite ? 0 : 1;
    await db.run('UPDATE quotes SET is_favorite = ? WHERE id = ?', [next, id]);
    set({ quotes: get().quotes.map((x) => (x.id === id ? { ...x, is_favorite: next } : x)) });
    persistNow(get);
    notifySync('quotes');
  },
});
