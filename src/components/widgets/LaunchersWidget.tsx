import { FolderPlus, Maximize2, Rocket, Settings2 } from 'lucide-react';
import { useApp } from '../../app/store';

export function LaunchersWidget() {
  const groups = useApp((s) => s.groups);
  const groupLinks = useApp((s) => s.groupLinks);
  const launchGroup = useApp((s) => s.launchGroup);
  const setModal = useApp((s) => s.setModal);

  const ordered = [...groups].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id).slice(0, 5);

  return (
    <section className="widget glass" aria-label="Launch groups" data-widget="tabGroups">
      <div className="widget-head">
        <span className="widget-icon">
          <Rocket />
        </span>
        <div className="grow">
          <div className="widget-title">Launchers</div>
          <div className="widget-sub">Open a whole workspace in one click</div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => setModal('launchers')}
          aria-label="Manage launch groups"
          data-tip="Manage groups"
        >
          <Settings2 />
        </button>
      </div>

      {ordered.length ? (
        <div>
          {ordered.map((g) => {
            const count = groupLinks.filter((l) => l.group_id === g.id).length;
            return (
              <div key={g.id} className="launcher-row">
                <span className="l-dot" style={{ background: g.color ?? 'var(--accent)' }} />
                <span className="l-name">{g.name}</span>
                <span className="l-count">
                  {count} tab{count === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void launchGroup(g.id)}
                  disabled={count === 0}
                  aria-label={`Launch ${g.name}`}
                >
                  <Rocket /> Open
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="widget-empty">
          <FolderPlus />
          Group the tabs you open together — “Morning”, “Research”, “Launch”.
          <div style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setModal('launchers')}>
              <FolderPlus /> Create a group
            </button>
          </div>
        </div>
      )}

      <div className="widget-foot">
        <span>{groups.length > 5 ? `${groups.length} groups` : 'Open as a new window'}</span>
        <button type="button" className="link-btn" onClick={() => setModal('launchers')}>
          Manage <Maximize2 size={11} />
        </button>
      </div>
    </section>
  );
}
