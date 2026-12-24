import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ExternalLink,
  FolderPlus,
  Globe,
  Pencil,
  Plus,
  Rocket,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { prettyHost } from '../../app/platform';
import { GROUP_COLORS } from '../../shared/defaults';
import { ConfirmDialog, Modal } from '../ui';

const COLOR_LIST = Object.entries(GROUP_COLORS);

export function LaunchersModal({ onClose }: { onClose: () => void }) {
  const groups = useApp((s) => s.groups);
  const groupLinks = useApp((s) => s.groupLinks);
  const addGroup = useApp((s) => s.addGroup);
  const updateGroup = useApp((s) => s.updateGroup);
  const deleteGroup = useApp((s) => s.deleteGroup);
  const addGroupLink = useApp((s) => s.addGroupLink);
  const updateGroupLink = useApp((s) => s.updateGroupLink);
  const deleteGroupLink = useApp((s) => s.deleteGroupLink);
  const launchGroup = useApp((s) => s.launchGroup);
  const openUrl = useApp((s) => s.openUrl);

  const ordered = useMemo(() => [...groups].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id), [groups]);
  const [selectedId, setSelectedId] = useState<number | null>(ordered[0]?.id ?? null);

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupColor, setNewGroupColor] = useState(COLOR_LIST[0]?.[0] ?? 'amber');

  const [editingGroup, setEditingGroup] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');

  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [editingLinkId, setEditingLinkId] = useState<number | null>(null);
  const [editLinkTitle, setEditLinkTitle] = useState('');
  const [editLinkUrl, setEditLinkUrl] = useState('');
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);
  const [launching, setLaunching] = useState(false);

  useEffect(() => {
    if (selectedId != null && !groups.some((g) => g.id === selectedId)) {
      setSelectedId(ordered[0]?.id ?? null);
    }
    if (selectedId == null && ordered.length) setSelectedId(ordered[0].id);
  }, [groups, ordered, selectedId]);

  const active = selectedId != null ? groups.find((g) => g.id === selectedId) ?? null : null;
  const links = useMemo(
    () =>
      groupLinks
        .filter((l) => l.group_id === active?.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    [groupLinks, active?.id],
  );

  const submitGroup = async (event: FormEvent) => {
    event.preventDefault();
    const name = newGroupName.trim();
    if (!name) return;
    const created = await addGroup(name, newGroupColor);
    setNewGroupName('');
    if (created) {
      setSelectedId(created.id);
      setEditingGroup(false);
      setEditingLinkId(null);
    }
  };

  const submitLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!active || !linkUrl.trim()) return;
    await addGroupLink(active.id, linkTitle.trim(), linkUrl.trim());
    setLinkTitle('');
    setLinkUrl('');
  };

  const beginEditLink = (id: number) => {
    const l = groupLinks.find((x) => x.id === id);
    if (!l) return;
    setEditingLinkId(id);
    setEditLinkTitle(l.title);
    setEditLinkUrl(l.url);
  };

  const commitEditLink = async () => {
    if (editingLinkId == null) return;
    await updateGroupLink(editingLinkId, { title: editLinkTitle.trim(), url: editLinkUrl.trim() });
    setEditingLinkId(null);
  };

  const beginEditGroup = () => {
    if (!active) return;
    setGroupNameDraft(active.name);
    setEditingGroup(true);
  };

  const commitGroup = async () => {
    if (!active) return;
    const clean = groupNameDraft.trim();
    setEditingGroup(false);
    if (clean && clean !== active.name) await updateGroup(active.id, { name: clean });
  };

  const launch = async () => {
    if (!active) return;
    setLaunching(true);
    try {
      await launchGroup(active.id);
    } finally {
      setLaunching(false);
    }
  };

  const colorHex = (key?: string | null) => (key && GROUP_COLORS[key]) || GROUP_COLORS.amber;

  return (
    <Modal
      title="Launchers"
      subtitle="Group the tabs you open together and launch the whole set in a new window"
      icon={<Rocket />}
      onClose={onClose}
      size="lg"
      bodyClass="launch-body"
    >
      <div className="ln-layout">
        <aside className="ln-side">
          <div className="ln-side-head">
            <span className="eyebrow">Groups</span>
            <span className="tiny muted">{groups.length}</span>
          </div>
          <div className="ln-groups scroll-y">
            {ordered.length === 0 && <div className="ln-groups-empty">No groups yet — create one below.</div>}
            {ordered.map((g) => {
              const count = groupLinks.filter((l) => l.group_id === g.id).length;
              return (
                <button
                  key={g.id}
                  type="button"
                  className={`ln-group ${g.id === selectedId ? 'is-active' : ''}`}
                  onClick={() => {
                    setSelectedId(g.id);
                    setEditingGroup(false);
                    setEditingLinkId(null);
                  }}
                >
                  <span className="dot" style={{ background: colorHex(g.color) }} />
                  <span className="grow truncate">{g.name}</span>
                  <span className="ln-group-count">{count}</span>
                </button>
              );
            })}
          </div>
          <form className="ln-new-group" onSubmit={submitGroup}>
            <input
              className="input sm"
              placeholder="New group name"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              maxLength={50}
              aria-label="New group name"
            />
            <div className="ln-colors" role="group" aria-label="Group color">
              {COLOR_LIST.map(([key, hex]) => (
                <button
                  key={key}
                  type="button"
                  className={`ln-color ${newGroupColor === key ? 'is-active' : ''}`}
                  style={{ background: hex }}
                  onClick={() => setNewGroupColor(key)}
                  aria-label={`Color ${key}`}
                  aria-pressed={newGroupColor === key}
                />
              ))}
            </div>
            <button type="submit" className="btn btn-sm btn-primary btn-block" disabled={!newGroupName.trim()}>
              <FolderPlus /> Create group
            </button>
          </form>
        </aside>

        <section className="ln-main">
          {active ? (
            <>
              <div className="ln-main-head">
                <div className="grow">
                  {editingGroup ? (
                    <div className="row gap-6">
                      <input
                        className="input"
                        value={groupNameDraft}
                        onChange={(e) => setGroupNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitGroup();
                          if (e.key === 'Escape') {
                            e.stopPropagation();
                            setEditingGroup(false);
                          }
                        }}
                        autoFocus
                        maxLength={50}
                        aria-label="Group name"
                      />
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void commitGroup()}>
                        <Check /> Save
                      </button>
                      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingGroup(false)}>
                        <X /> Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <h3 className="ln-title">
                        <span className="dot" style={{ width: 10, height: 10, background: colorHex(active.color) }} />
                        {active.name}
                      </h3>
                      <div className="tiny muted">
                        {links.length} link{links.length === 1 ? '' : 's'} · opens in a new window
                      </div>
                    </>
                  )}
                </div>
                {!editingGroup && (
                  <div className="row gap-6">
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => void launch()} disabled={launching || links.length === 0}>
                      <Rocket /> {launching ? 'Opening…' : 'Launch'}
                    </button>
                    <button type="button" className="icon-btn sm" onClick={beginEditGroup} aria-label="Rename group" data-tip="Rename">
                      <Pencil />
                    </button>
                    <button
                      type="button"
                      className="icon-btn sm is-danger"
                      onClick={() => setConfirmDeleteGroup(true)}
                      aria-label="Delete group"
                      data-tip="Delete group"
                    >
                      <Trash2 />
                    </button>
                  </div>
                )}
              </div>

              <div className="ln-colors-row" role="group" aria-label="Group color">
                {COLOR_LIST.map(([key, hex]) => (
                  <button
                    key={key}
                    type="button"
                    className={`ln-color ${active.color === key ? 'is-active' : ''}`}
                    style={{ background: hex }}
                    onClick={() => void updateGroup(active.id, { color: key })}
                    aria-label={`Set color ${key}`}
                    aria-pressed={active.color === key}
                  />
                ))}
                <span className="tiny muted" style={{ marginLeft: 4 }}>
                  Group color
                </span>
              </div>

              <div className="ln-links scroll-y">
                {links.length === 0 ? (
                  <div className="empty">
                    <Globe />
                    <div className="empty-title">No links in “{active.name}” yet</div>
                    <div className="empty-desc">Add the sites you always open together — docs, dashboards, inbox, calendar.</div>
                  </div>
                ) : (
                  links.map((l) =>
                    editingLinkId === l.id ? (
                      <div key={l.id} className="ln-link is-editing">
                        <div className="ln-edit-grid">
                          <input
                            className="input sm"
                            value={editLinkTitle}
                            onChange={(e) => setEditLinkTitle(e.target.value)}
                            placeholder="Title"
                            aria-label="Link title"
                          />
                          <input
                            className="input sm"
                            value={editLinkUrl}
                            onChange={(e) => setEditLinkUrl(e.target.value)}
                            placeholder="https://…"
                            aria-label="Link URL"
                          />
                        </div>
                        <div className="row gap-6">
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => void commitEditLink()}>
                            <Check /> Save
                          </button>
                          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditingLinkId(null)}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div key={l.id} className="ln-link">
                        <span className="ln-link-fav">
                          <Globe size={15} />
                        </span>
                        <button type="button" className="ln-link-main" onClick={() => void openUrl(l.url)} title={l.url}>
                          <span className="ln-link-title truncate">{l.title}</span>
                          <span className="ln-link-url truncate">{prettyHost(l.url)}</span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm"
                          onClick={() => void openUrl(l.url)}
                          aria-label={`Open ${l.title}`}
                          data-tip="Open"
                        >
                          <ExternalLink />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm"
                          onClick={() => beginEditLink(l.id)}
                          aria-label={`Edit ${l.title}`}
                          data-tip="Edit"
                        >
                          <Pencil />
                        </button>
                        <button
                          type="button"
                          className="icon-btn sm is-danger"
                          onClick={() => void deleteGroupLink(l.id)}
                          aria-label={`Delete ${l.title}`}
                          data-tip="Remove"
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ),
                  )
                )}
              </div>

              <form className="ln-add-link" onSubmit={submitLink}>
                <input
                  className="input sm"
                  placeholder="Title (optional)"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  aria-label="New link title"
                  style={{ maxWidth: 170 }}
                />
                <input
                  className="input sm grow"
                  placeholder="example.com or full URL"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  aria-label="New link URL"
                />
                <button type="submit" className="btn btn-sm btn-primary" disabled={!linkUrl.trim()}>
                  <Plus /> Add link
                </button>
              </form>
            </>
          ) : (
            <div className="empty ln-empty">
              <Rocket />
              <div className="empty-title">Open a whole workspace in one click</div>
              <div className="empty-desc">
                Create a group like “Morning”, “Research” or “Launch day”, add its links, and launch them together whenever you
                start a session. Groups can also be toggled during Balance Mode.
              </div>
            </div>
          )}
        </section>
      </div>

      {confirmDeleteGroup && active && (
        <ConfirmDialog
          title={`Delete “${active.name}”?`}
          message={
            <>
              The group and its {links.length} saved link{links.length === 1 ? '' : 's'} will be removed.
            </>
          }
          confirmLabel="Delete group"
          danger
          onCancel={() => setConfirmDeleteGroup(false)}
          onConfirm={() => {
            setConfirmDeleteGroup(false);
            void deleteGroup(active.id);
          }}
        />
      )}
    </Modal>
  );
}
