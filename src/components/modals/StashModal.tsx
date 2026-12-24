import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  ExternalLink,
  FolderPlus,
  Globe,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { UI_EVENTS, onUi } from '../../app/uiBus';
import { prettyHost } from '../../app/platform';
import { relativeTime } from '../../shared/date';
import { ConfirmDialog, Modal } from '../ui';

/** Parses lines of "url" or "Title | url" into tabs. */
function parseLinkLines(text: string): { title: string; url: string }[] {
  const out: { title: string; url: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let title = '';
    let url = line;
    const bar = line.indexOf('|');
    if (bar > 0) {
      title = line.slice(0, bar).trim();
      url = line.slice(bar + 1).trim();
    }
    out.push({ title, url });
  }
  return out;
}

export function StashModal({ onClose }: { onClose: () => void }) {
  const stashes = useApp((s) => s.stashes);
  const stashItems = useApp((s) => s.stashItems);
  const captureCurrentWindow = useApp((s) => s.captureCurrentWindow);
  const createStash = useApp((s) => s.createStash);
  const renameStash = useApp((s) => s.renameStash);
  const deleteStash = useApp((s) => s.deleteStash);
  const deleteStashItem = useApp((s) => s.deleteStashItem);
  const addStashItem = useApp((s) => s.addStashItem);
  const restoreStash = useApp((s) => s.restoreStash);
  const openUrl = useApp((s) => s.openUrl);
  const toast = useApp((s) => s.toast);

  const [selectedId, setSelectedId] = useState<number | null>(stashes[0]?.id ?? null);
  const [capturing, setCapturing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [itemTitle, setItemTitle] = useState('');
  const [itemUrl, setItemUrl] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLinks, setNewLinks] = useState('');
  const [newError, setNewError] = useState('');

  useEffect(() => {
    const off = onUi<number>(UI_EVENTS.openStash, (stashId) => {
      if (stashId != null) {
        setSelectedId(stashId);
        setRenaming(false);
        setAddingItem(false);
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (selectedId != null && !stashes.some((s) => s.id === selectedId)) {
      setSelectedId(stashes[0]?.id ?? null);
    }
    if (selectedId == null && stashes.length) setSelectedId(stashes[0].id);
  }, [stashes, selectedId]);

  const active = selectedId != null ? stashes.find((s) => s.id === selectedId) ?? null : null;
  const items = useMemo(
    () =>
      stashItems
        .filter((i) => i.stash_id === active?.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    [stashItems, active?.id],
  );
  const countFor = (stashId: number) => stashItems.filter((i) => i.stash_id === stashId).length;

  const handleCapture = async () => {
    setCapturing(true);
    try {
      await captureCurrentWindow();
    } finally {
      setCapturing(false);
    }
  };

  const beginRename = () => {
    if (!active) return;
    setRenameDraft(active.name);
    setRenaming(true);
  };

  const commitRename = async () => {
    if (!active) return;
    const clean = renameDraft.trim();
    setRenaming(false);
    if (clean && clean !== active.name) await renameStash(active.id, clean);
  };

  const submitNewItem = async (event: FormEvent) => {
    event.preventDefault();
    if (!active || !itemUrl.trim()) return;
    await addStashItem(active.id, itemTitle.trim(), itemUrl.trim());
    setItemTitle('');
    setItemUrl('');
    setAddingItem(false);
  };

  const submitStash = async (event: FormEvent) => {
    event.preventDefault();
    const name = newName.trim();
    const tabs = parseLinkLines(newLinks);
    if (!name) {
      setNewError('Name your stash.');
      return;
    }
    if (!tabs.length) {
      setNewError('Add at least one link (one per line).');
      return;
    }
    setNewError('');
    const id = await createStash(
      name,
      tabs.map((t) => ({ title: t.title || prettyHost(t.url), url: t.url })),
    );
    if (id != null) {
      setSelectedId(id);
      setNewName('');
      setNewLinks('');
      setCreating(false);
    }
  };

  const totalTabs = stashItems.length;

  return (
    <Modal
      title="Tab stash"
      subtitle="Set aside a window of tabs and bring it back whenever you need it"
      icon={<Archive />}
      onClose={onClose}
      size="xl"
      bodyClass="stash-body"
      headExtra={
        <div className="row gap-8">
          <button type="button" className="btn btn-sm" onClick={() => setCreating((v) => !v)}>
            <FolderPlus /> New stash
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleCapture()} disabled={capturing}>
            <ArchiveRestore /> {capturing ? 'Capturing…' : 'Stash this window'}
          </button>
        </div>
      }
    >
      <div className="st-layout">
        <aside className="st-side">
          <div className="st-side-head">
            <span className="eyebrow">Stashes</span>
            <span className="tiny muted">
              {stashes.length} · {totalTabs} tab{totalTabs === 1 ? '' : 's'}
            </span>
          </div>
          <div className="st-list scroll-y">
            {stashes.length === 0 ? (
              <div className="st-list-empty">No stashes yet.</div>
            ) : (
              stashes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`st-list-item ${s.id === selectedId ? 'is-active' : ''}`}
                  onClick={() => {
                    setSelectedId(s.id);
                    setRenaming(false);
                    setAddingItem(false);
                  }}
                >
                  <span className="st-list-name truncate">{s.name}</span>
                  <span className="st-list-meta">
                    {countFor(s.id)} tab{countFor(s.id) === 1 ? '' : 's'} · {relativeTime(s.created_at)}
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="st-side-foot">
            <Globe size={12} /> Only http(s) links can be stashed. Nook never reads page content.
          </div>
        </aside>

        <section className="st-main">
          {creating ? (
            <form className="st-create" onSubmit={submitStash}>
              <div className="row-between">
                <h3 className="st-main-title">New stash</h3>
                <button type="button" className="icon-btn sm" onClick={() => setCreating(false)} aria-label="Cancel new stash">
                  <X />
                </button>
              </div>
              <div className="field">
                <label htmlFor="st-name">Name</label>
                <input
                  id="st-name"
                  className="input"
                  placeholder="Weekend reading, Launch research…"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  maxLength={80}
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="st-links">Links — one per line, optionally “Title | URL”</label>
                <textarea
                  id="st-links"
                  className="textarea mono st-links-input"
                  placeholder={'Docs | https://developer.mozilla.org\nhttps://news.ycombinator.com'}
                  value={newLinks}
                  onChange={(e) => setNewLinks(e.target.value)}
                  rows={7}
                  spellCheck={false}
                />
                <div className="field-hint">Each line becomes a tab in the stash. Titles default to the site name.</div>
              </div>
              {newError && <div className="field-error">{newError}</div>}
              <div className="row">
                <button type="submit" className="btn btn-primary" disabled={!newName.trim() || !newLinks.trim()}>
                  <Plus /> Save stash
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : active ? (
            <>
              <div className="st-main-head">
                <div className="grow">
                  {renaming ? (
                    <div className="row gap-6">
                      <input
                        className="input"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename();
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setRenaming(false);
                          }
                        }}
                        autoFocus
                        aria-label="Stash name"
                      />
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void commitRename()}>
                        <Check /> Save
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRenaming(false)}>
                        <X /> Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <h3 className="st-main-title">{active.name}</h3>
                      <div className="tiny muted">
                        Saved {relativeTime(active.created_at)} · {items.length} tab{items.length === 1 ? '' : 's'}
                      </div>
                    </>
                  )}
                </div>
                {!renaming && (
                  <div className="row gap-6">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => void restoreStash(active.id)} disabled={items.length === 0}>
                      <ArchiveRestore /> Restore all
                    </button>
                    <button type="button" className="icon-btn sm" onClick={beginRename} aria-label="Rename stash" data-tip="Rename">
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm is-danger"
                      onClick={() => setConfirmDelete(true)}
                      aria-label="Delete stash"
                      data-tip="Delete stash"
                    >
                      <Trash2 />
                    </button>
                  </div>
                )}
              </div>

              {items.length === 0 ? (
                <div className="empty">
                  <Archive />
                  <div className="empty-title">This stash is empty</div>
                  <div className="empty-desc">Add a link below, or delete the stash.</div>
                </div>
              ) : (
                <div className="st-items scroll-y">
                  {items.map((item) => (
                    <div key={item.id} className="st-item">
                      <span className="st-item-fav" aria-hidden="true">
                        {item.favicon_url ? (
                          <img
                            src={item.favicon_url}
                            alt=""
                            width={18}
                            height={18}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <Globe size={15} />
                        )}
                      </span>
                      <button type="button" className="st-item-main" onClick={() => void openUrl(item.url)} title={item.url}>
                        <span className="st-item-title truncate">{item.title}</span>
                        <span className="st-item-url truncate">{prettyHost(item.url)}</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn sm"
                        onClick={() => void openUrl(item.url)}
                        aria-label={`Open ${item.title}`}
                        data-tip="Open tab"
                      >
                        <ExternalLink />
                      </button>
                      <button
                        type="button"
                        className="icon-btn sm is-danger"
                        onClick={() => void deleteStashItem(item.id)}
                        aria-label={`Remove ${item.title} from stash`}
                        data-tip="Remove"
                      >
                        <Trash2 />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {addingItem ? (
                <form className="st-add-item" onSubmit={submitNewItem}>
                  <input
                    className="input sm"
                    placeholder="Title (optional)"
                    value={itemTitle}
                    onChange={(e) => setItemTitle(e.target.value)}
                    aria-label="Tab title"
                    style={{ maxWidth: 180 }}
                  />
                  <input
                    className="input sm grow"
                    placeholder="https://example.com"
                    value={itemUrl}
                    onChange={(e) => setItemUrl(e.target.value)}
                    aria-label="Tab URL"
                    autoFocus
                  />
                  <button type="submit" className="btn btn-sm btn-primary" disabled={!itemUrl.trim()}>
                    Add
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAddingItem(false)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <button type="button" className="link-btn st-add-trigger" onClick={() => setAddingItem(true)}>
                  <Plus size={13} /> Add a link to this stash
                </button>
              )}
            </>
          ) : (
            <div className="empty st-empty-main">
              <Archive />
              <div className="empty-title">Stash a busy window for later</div>
              <div className="empty-desc">
                Capture every open tab in this window as a named stash, or build one by hand from a list of links. Restoring opens
                them together in a new window. Stashes live in your local database and are searchable from the command palette.
              </div>
              <div className="row gap-8" style={{ marginTop: 6 }}>
                <button type="button" className="btn btn-primary" onClick={() => void handleCapture()} disabled={capturing}>
                  <ArchiveRestore /> {capturing ? 'Capturing…' : 'Stash this window'}
                </button>
                <button type="button" className="btn" onClick={() => setCreating(true)}>
                  <FolderPlus /> Build a stash manually
                </button>
              </div>
              <div className="tiny muted" style={{ marginTop: 8 }}>
                <Link2 size={11} style={{ display: 'inline', verticalAlign: '-1px' }} /> Tip: stashed links also show up in
                ⌘/Ctrl+K search.
              </div>
            </div>
          )}
        </section>
      </div>

      {confirmDelete && active && (
        <ConfirmDialog
          title="Delete this stash?"
          message={
            <>
              “{active.name}” and its {items.length} saved link{items.length === 1 ? '' : 's'} will be removed. Open tabs are not
              affected.
            </>
          }
          confirmLabel="Delete stash"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            void deleteStash(active.id);
          }}
        />
      )}
    </Modal>
  );
}
