import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  ExternalLink,
  Folder,
  FolderOpen,
  Info,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useApp } from '../../app/store';
import {
  findBookmarkPath,
  flattenBookmarks,
  folderBookmarkCount,
  hueForString,
  loadBookmarkTree,
  monogramFor,
  type BookmarkNode,
} from '../../app/browser';
import { prettyHost } from '../../app/platform';
import { Modal, Spinner } from '../ui';

interface FolderEntry {
  node: BookmarkNode;
  depth: number;
}

function collectFolders(nodes: BookmarkNode[], depth: number, out: FolderEntry[]): void {
  for (const node of nodes) {
    if (node.url) continue;
    out.push({ node, depth });
    if (node.children?.length) collectFolders(node.children, depth + 1, out);
  }
}

function isWebUrl(url?: string): boolean {
  return Boolean(url && /^https?:\/\//i.test(url));
}

export function BookmarksModal({ onClose }: { onClose: () => void }) {
  const openUrl = useApp((s) => s.openUrl);
  const toast = useApp((s) => s.toast);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tree, setTree] = useState<BookmarkNode[]>([]);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await loadBookmarkTree();
    setLoading(false);
    if (!res.ok) {
      setError(res.error ?? 'Could not read bookmarks.');
      setTree([]);
      return;
    }
    setTree(res.tree);
    // Pick the first top-level folder that actually has bookmarks (usually "Bookmarks bar").
    const roots = res.tree[0]?.children ?? res.tree;
    const firstWithContent =
      roots.find((f) => !f.url && folderBookmarkCount(f) > 0) ?? roots.find((f) => !f.url) ?? null;
    setFolderId((prev) => prev ?? firstWithContent?.id ?? null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const folders = useMemo(() => {
    const out: FolderEntry[] = [];
    const roots = tree[0]?.children ?? tree;
    collectFolders(roots, 0, out);
    return out;
  }, [tree]);

  const allBookmarks = useMemo(() => {
    const out: BookmarkNode[] = [];
    const roots = tree[0]?.children ?? tree;
    for (const root of roots) flattenBookmarks(root, out);
    return out;
  }, [tree]);

  const totalWeb = useMemo(() => allBookmarks.filter((b) => isWebUrl(b.url)).length, [allBookmarks]);

  const selectedFolder = useMemo(() => (folderId ? folders.find((f) => f.node.id === folderId)?.node ?? null : null), [folders, folderId]);

  const trail = useMemo(() => {
    if (!selectedFolder) return [] as BookmarkNode[];
    const found = findBookmarkPath(tree, (n) => n.id === selectedFolder.id);
    if (!found) return [selectedFolder];
    // Drop the invisible root node (id "0") and keep the rest.
    return found.filter((n, i) => !(i === 0 && n.id === '0' && found.length > 1));
  }, [tree, selectedFolder]);

  const directItems = useMemo(() => {
    if (!selectedFolder) return { subfolders: [] as BookmarkNode[], bookmarks: [] as BookmarkNode[] };
    const children = selectedFolder.children ?? [];
    return {
      subfolders: children.filter((c) => !c.url),
      bookmarks: children.filter((c) => c.url && isWebUrl(c.url)),
    };
  }, [selectedFolder]);

  const query = search.trim().toLowerCase();
  const searchResults = useMemo(() => {
    if (!query) return [];
    return allBookmarks
      .filter((b) => isWebUrl(b.url))
      .filter((b) => `${b.title} ${b.url}`.toLowerCase().includes(query))
      .slice(0, 200);
  }, [allBookmarks, query]);

  const openAll = async (items: BookmarkNode[]) => {
    const web = items.filter((b) => isWebUrl(b.url)).slice(0, 15);
    if (!web.length) {
      toast('No web links to open in this folder.');
      return;
    }
    for (const item of web) await openUrl(item.url!);
    if (items.length > web.length) toast(`Opened the first ${web.length} links.`);
  };

  return (
    <Modal
      title="Bookmarks"
      subtitle="A calm read-only view of your browser bookmarks — nothing is copied or uploaded"
      icon={<Bookmark />}
      onClose={onClose}
      size="xl"
      bodyClass="bm-body"
      headExtra={
        <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Spinner size={12} /> : <RefreshCw />} Refresh
        </button>
      }
    >
      {loading && tree.length === 0 ? (
        <div className="empty" style={{ minHeight: 340 }}>
          <Spinner size={22} />
          <div className="empty-title">Reading your bookmarks…</div>
        </div>
      ) : error ? (
        <div className="empty bm-error" style={{ minHeight: 340 }}>
          <Info />
          <div className="empty-title">Bookmarks aren’t available here</div>
          <div className="empty-desc">{error}</div>
          <button type="button" className="btn btn-sm" onClick={() => void load()}>
            <RefreshCw /> Try again
          </button>
        </div>
      ) : (
        <div className="bm-layout">
          <aside className="bm-side">
            <div className="bm-side-head">
              <span className="eyebrow">Folders</span>
              <span className="tiny muted">{totalWeb} links</span>
            </div>
            <div className="bm-folders scroll-y">
              {folders.length === 0 && <div className="bm-side-empty">No bookmark folders found.</div>}
              {folders.map(({ node, depth }) => {
                const active = node.id === folderId && !query;
                const count = folderBookmarkCount(node);
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`bm-folder ${active ? 'is-active' : ''}`}
                    style={{ paddingLeft: 10 + depth * 14 }}
                    onClick={() => {
                      setFolderId(node.id);
                      setSearch('');
                    }}
                    title={node.title || 'Untitled folder'}
                  >
                    {active ? <FolderOpen size={14} /> : <Folder size={14} />}
                    <span className="grow truncate">{node.title || 'Untitled folder'}</span>
                    <span className="bm-folder-count">{count}</span>
                  </button>
                );
              })}
            </div>
            <div className="bm-side-foot">
              <Info size={12} /> Open a bookmark to visit it in a new tab. Edit or add bookmarks in your browser’s own bookmark
              manager.
            </div>
          </aside>

          <section className="bm-main">
            <div className="bm-top">
              <div className="bm-crumbs grow">
                {query ? (
                  <>
                    <Search size={13} />
                    <span className="bm-crumb is-current">Search: “{search.trim()}”</span>
                  </>
                ) : trail.length > 0 ? (
                  trail.map((node, i) => {
                    const isLast = i === trail.length - 1;
                    const entry = folders.find((f) => f.node.id === node.id);
                    return (
                      <span key={node.id} className="bm-crumb-wrap">
                        {i > 0 && <ChevronRight size={12} className="bm-crumb-sep" />}
                        <button
                          type="button"
                          className={`bm-crumb ${isLast ? 'is-current' : ''}`}
                          onClick={() => entry && setFolderId(node.id)}
                          disabled={!entry}
                        >
                          {node.title || 'Bookmarks'}
                        </button>
                      </span>
                    );
                  })
                ) : (
                  <span className="bm-crumb is-current">Bookmarks</span>
                )}
              </div>
              <div className="bm-search">
                <Search />
                <input
                  className="input sm"
                  placeholder="Search all bookmarks…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search bookmarks"
                />
                {search && (
                  <button type="button" className="icon-btn xs" onClick={() => setSearch('')} aria-label="Clear bookmark search">
                    <X />
                  </button>
                )}
              </div>
            </div>

            {query ? (
              <div className="bm-list scroll-y">
                {searchResults.length === 0 ? (
                  <div className="empty" style={{ minHeight: 240 }}>
                    <Search />
                    <div className="empty-title">No bookmarks match “{search.trim()}”</div>
                    <div className="empty-desc">Try a shorter phrase, a site name or part of a URL.</div>
                  </div>
                ) : (
                  <>
                    <div className="bm-result-count tiny muted">
                      {searchResults.length} result{searchResults.length === 1 ? '' : 's'} across all folders
                    </div>
                    {searchResults.map((b) => (
                      <BookmarkRow key={b.id} node={b} onOpen={() => void openUrl(b.url!)} />
                    ))}
                  </>
                )}
              </div>
            ) : selectedFolder ? (
              <div className="bm-list scroll-y">
                {directItems.subfolders.length > 0 && (
                  <div className="bm-subfolders">
                    {directItems.subfolders.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        className="bm-subfolder"
                        onClick={() => setFolderId(sub.id)}
                        title={sub.title || 'Untitled folder'}
                      >
                        <Folder size={15} />
                        <span className="grow truncate">{sub.title || 'Untitled folder'}</span>
                        <span className="bm-folder-count">{folderBookmarkCount(sub)}</span>
                      </button>
                    ))}
                  </div>
                )}

                {directItems.bookmarks.length === 0 && directItems.subfolders.length === 0 ? (
                  <div className="empty" style={{ minHeight: 240 }}>
                    <FolderOpen />
                    <div className="empty-title">This folder is empty</div>
                    <div className="empty-desc">
                      Pick another folder on the left, or search across every bookmark in your browser.
                    </div>
                  </div>
                ) : (
                  <>
                    {directItems.bookmarks.length > 1 && (
                      <div className="bm-list-head">
                        <span className="tiny muted">
                          {directItems.bookmarks.length} bookmark{directItems.bookmarks.length === 1 ? '' : 's'} in this folder
                        </span>
                        <button type="button" className="link-btn" onClick={() => void openAll(directItems.bookmarks)}>
                          <ExternalLink size={12} /> Open all (up to 15)
                        </button>
                      </div>
                    )}
                    {directItems.bookmarks.map((b) => (
                      <BookmarkRow key={b.id} node={b} onOpen={() => void openUrl(b.url!)} />
                    ))}
                  </>
                )}
              </div>
            ) : (
              <div className="empty" style={{ minHeight: 260 }}>
                <Bookmark />
                <div className="empty-title">No bookmarks found</div>
                <div className="empty-desc">Your browser bookmark folders will appear here.</div>
              </div>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}

function BookmarkRow({ node, onOpen }: { node: BookmarkNode; onOpen: () => void }) {
  const url = node.url ?? '';
  const host = prettyHost(url);
  const hue = hueForString(host || node.title || 'b');
  const title = node.title?.trim() || host || 'Untitled bookmark';
  return (
    <div className="bm-item">
      <span
        className="bm-fav"
        style={{
          background: `linear-gradient(145deg, hsl(${hue} 32% 38%), hsl(${(hue + 28) % 360} 30% 26%))`,
        }}
        aria-hidden="true"
      >
        {monogramFor(title, url)}
      </span>
      <button type="button" className="bm-item-main" onClick={onOpen} title={url}>
        <span className="bm-item-title truncate">{title}</span>
        <span className="bm-item-url truncate">{host}</span>
      </button>
      <button type="button" className="icon-btn sm" onClick={onOpen} aria-label={`Open ${title}`} data-tip="Open">
        <ExternalLink />
      </button>
    </div>
  );
}
