import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Link2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { bundledStaticUrl, defaultWallpaperUrl, loadWallpaperUrl } from '../../app/assets';
import { WALLPAPER_ADJUSTMENTS_DEFAULT } from '../../shared/defaults';
import type { Wallpaper, WallpaperAdjustments, WallpaperRotation } from '../../shared/types';
import { ConfirmDialog, Modal, RangeField, Segmented, Spinner } from '../ui';

const ROTATION_OPTIONS: { value: WallpaperRotation; label: string; hint: string }[] = [
  { value: 'daily', label: 'Daily', hint: 'A new wallpaper each day, at your day rollover hour' },
  { value: 'newtab', label: 'Every new tab', hint: 'Rotates through visible wallpapers each time you open a tab' },
  { value: 'hourly', label: 'Hourly', hint: 'Changes every hour on the hour' },
  { value: 'pinned', label: 'Pinned', hint: 'Stays on whichever wallpaper you select' },
];

function useWallpaperPreviews(wallpapers: Wallpaper[]): Record<number, string> {
  const [urls, setUrls] = useState<Record<number, string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: Record<number, string> = {};
      for (const wp of wallpapers) {
        if (!wp.is_custom) {
          next[wp.id] = bundledStaticUrl(wp.opfs_path) ?? defaultWallpaperUrl();
        } else {
          const u = await loadWallpaperUrl(wp).catch(() => null);
          next[wp.id] = u ?? defaultWallpaperUrl();
        }
      }
      if (!cancelled) setUrls(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [wallpapers]);

  return urls;
}

export function WallpapersModal({ onClose }: { onClose: () => void }) {
  const wallpapers = useApp((s) => s.wallpapers);
  const settings = useApp((s) => s.settings.wallpaper);
  const setWallpaper = useApp((s) => s.setWallpaper);
  const addCustomWallpaper = useApp((s) => s.addCustomWallpaper);
  const addWallpaperFromUrl = useApp((s) => s.addWallpaperFromUrl);
  const toggleFavoriteWallpaper = useApp((s) => s.toggleFavoriteWallpaper);
  const toggleHideWallpaper = useApp((s) => s.toggleHideWallpaper);
  const deleteWallpaper = useApp((s) => s.deleteWallpaper);
  const updateWallpaperAdjustments = useApp((s) => s.updateWallpaperAdjustments);
  const setWallpaperRotation = useApp((s) => s.setWallpaperRotation);
  const rotateWallpaper = useApp((s) => s.rotateWallpaper);
  const toast = useApp((s) => s.toast);

  const previews = useWallpaperPreviews(wallpapers);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [urlTitle, setUrlTitle] = useState('');
  const [urlBusy, setUrlBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Wallpaper | null>(null);
  const [adjustments, setAdjustments] = useState<WallpaperAdjustments>(settings.adjustments);
  const adjTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adjRef = useRef(adjustments);
  adjRef.current = adjustments;

  // Keep local slider state in sync when the store changes elsewhere (e.g. reset).
  useEffect(() => {
    setAdjustments(settings.adjustments);
  }, [settings.adjustments]);

  useEffect(() => {
    return () => {
      if (adjTimer.current) {
        clearTimeout(adjTimer.current);
        void updateWallpaperAdjustments(adjRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patchAdjustments = (patch: Partial<WallpaperAdjustments>) => {
    const next = { ...adjRef.current, ...patch };
    setAdjustments(next);
    adjRef.current = next;
    if (adjTimer.current) clearTimeout(adjTimer.current);
    adjTimer.current = setTimeout(() => {
      adjTimer.current = null;
      void updateWallpaperAdjustments(next);
    }, 90);
  };

  const resetAdjustments = () => {
    if (adjTimer.current) clearTimeout(adjTimer.current);
    adjTimer.current = null;
    setAdjustments(WALLPAPER_ADJUSTMENTS_DEFAULT);
    adjRef.current = WALLPAPER_ADJUSTMENTS_DEFAULT;
    void updateWallpaperAdjustments(WALLPAPER_ADJUSTMENTS_DEFAULT);
  };

  const handleFiles = async (files: FileList | File[] | null) => {
    const list = files ? Array.from(files) : [];
    if (!list.length) return;
    setUploading(true);
    try {
      for (const file of list) {
        await addCustomWallpaper(file);
      }
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void handleFiles(event.target.files);
  };

  const handleUrlSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const raw = urlInput.trim();
    if (!raw || urlBusy) return;
    setUrlBusy(true);
    try {
      const ok = await addWallpaperFromUrl(raw, urlTitle.trim() || undefined);
      if (ok) {
        setUrlInput('');
        setUrlTitle('');
        setUrlOpen(false);
      }
    } finally {
      setUrlBusy(false);
    }
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    if (uploading) return;
    const files = Array.from(event.dataTransfer.files).filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|avif)$/i.test(f.name));
    if (!files.length) {
      toast('Drop a JPG, PNG, WebP or AVIF image.', 'danger');
      return;
    }
    void handleFiles(files);
  };

  const activeId = settings.activeId;
  const visibleCount = wallpapers.filter((w) => w.is_hidden === 0).length;
  const customCount = wallpapers.filter((w) => w.is_custom === 1).length;
  const currentRotation = ROTATION_OPTIONS.find((r) => r.value === settings.rotation) ?? ROTATION_OPTIONS[0];

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (target) await deleteWallpaper(target.id);
  };

  return (
    <Modal
      title="Wallpapers"
      subtitle="Curated starter scenes plus your own uploads or photos from a URL, stored locally and never uploaded"
      icon={<ImageIcon />}
      onClose={() => {
        if (adjTimer.current) {
          clearTimeout(adjTimer.current);
          adjTimer.current = null;
          void updateWallpaperAdjustments(adjRef.current);
        }
        onClose();
      }}
      size="full"
      bodyClass="wall-body"
      headExtra={
        <div className="row gap-8">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void rotateWallpaper()}
            disabled={visibleCount < 2}
            title={visibleCount < 2 ? 'Need at least two visible wallpapers to rotate' : 'Switch to the next visible wallpaper'}
          >
            <RefreshCw /> Shuffle
          </button>
          <button
            type="button"
            className={`btn btn-sm ${urlOpen ? 'is-active' : ''}`}
            onClick={() => setUrlOpen((v) => !v)}
            disabled={uploading}
            aria-expanded={urlOpen}
            aria-controls="wall-url-panel"
          >
            <Link2 /> From URL
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Upload /> {uploading ? 'Importing…' : 'Upload image'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple
            className="sr-only"
            onChange={onFileChange}
            aria-label="Upload wallpaper images"
          />
        </div>
      }
    >
      <div className="wall-layout">
        {/* ------------------------- library ------------------------- */}
        <section className="wall-main scroll-y">
          <div
            className={`wall-drop ${dragOver ? 'is-over' : ''} ${uploading ? 'is-busy' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
          >
            <div className="wall-drop-icon">
              <ImagePlus />
            </div>
            <div className="grow">
              <div className="wall-drop-title">{uploading ? 'Saving to local storage…' : 'Drop an image here, or click Upload'}</div>
              <div className="wall-drop-desc">
                JPG, PNG, WebP or AVIF up to 40 MB. Images are saved in this browser’s private OPFS storage and never leave your
                device.
              </div>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Upload /> Choose files
            </button>
          </div>

          {urlOpen && (
            <form id="wall-url-panel" className="wall-url-card card-inset" onSubmit={handleUrlSubmit} noValidate>
              <div className="wall-url-head">
                <span className="wall-url-icon">
                  <Link2 size={16} />
                </span>
                <div className="grow">
                  <div className="wall-url-title">Add a photo from a URL</div>
                  <div className="wall-url-desc">
                    Paste a direct link to a JPG, PNG, WebP or AVIF image. Nook asks for access to that site, downloads the image once
                    and saves it locally in your library — future new tabs never touch the network.
                  </div>
                </div>
              </div>
              <div className="wall-url-row">
                <div className="field grow">
                  <label htmlFor="wall-url-input">Image URL</label>
                  <input
                    id="wall-url-input"
                    className="input mono"
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com/photo.jpg"
                    spellCheck={false}
                    autoComplete="off"
                    disabled={urlBusy}
                    autoFocus
                  />
                </div>
                <div className="field wall-url-title-field">
                  <label htmlFor="wall-url-name">Title (optional)</label>
                  <input
                    id="wall-url-name"
                    className="input"
                    value={urlTitle}
                    onChange={(e) => setUrlTitle(e.target.value)}
                    placeholder="e.g. Alpine dusk"
                    maxLength={50}
                    disabled={urlBusy}
                  />
                </div>
                <button type="submit" className="btn btn-primary wall-url-submit" disabled={!urlInput.trim() || urlBusy}>
                  {urlBusy ? <Spinner size={12} /> : <Link2 size={14} />} {urlBusy ? 'Fetching…' : 'Fetch & add'}
                </button>
              </div>
              <div className="tiny muted wall-url-hint">
                The image is fetched directly from the site you enter — nothing is sent to Nook or any third party. Images over 40 MB are
                rejected. The file is stored in this browser’s private OPFS storage.
              </div>
            </form>
          )}

          {wallpapers.length === 0 ? (
            <div className="empty" style={{ minHeight: 260 }}>
              <ImageIcon />
              <div className="empty-title">No wallpapers yet</div>
              <div className="empty-desc">Upload an image to get started, or reload Nook to restore the bundled collection.</div>
            </div>
          ) : (
            <div className="wall-grid">
              {wallpapers.map((wp) => {
                const active = wp.id === activeId;
                const hidden = wp.is_hidden === 1;
                const url = previews[wp.id] ?? defaultWallpaperUrl();
                return (
                  <div
                    key={wp.id}
                    className={`wall-card ${active ? 'is-active' : ''} ${hidden ? 'is-hidden' : ''} ${wp.is_custom ? 'is-custom' : ''}`}
                  >
                    <button
                      type="button"
                      className="wall-thumb"
                      style={{ backgroundImage: `url("${url}")` }}
                      onClick={() => void setWallpaper(wp.id)}
                      aria-label={`Use wallpaper ${wp.title ?? 'Untitled'}`}
                      aria-pressed={active}
                    >
                      {active && (
                        <span className="wall-active-badge">
                          <Check size={11} /> Active
                        </span>
                      )}
                      {hidden && <span className="wall-hidden-badge">Hidden</span>}
                      {wp.is_custom === 1 && <span className="wall-custom-badge">Yours</span>}
                    </button>
                    <div className="wall-card-foot">
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="wall-card-title truncate">{wp.title || 'Untitled'}</div>
                        <div className="tiny muted">{wp.is_custom ? 'Your upload' : 'Nook starter'}</div>
                      </div>
                      <div className="wall-card-actions">
                        <button
                          type="button"
                          className={`icon-btn xs ${wp.is_favorite ? 'is-active' : ''}`}
                          onClick={() => void toggleFavoriteWallpaper(wp.id)}
                          aria-label={wp.is_favorite ? `Remove ${wp.title} from favorites` : `Favorite ${wp.title}`}
                          aria-pressed={wp.is_favorite === 1}
                          data-tip={wp.is_favorite ? 'Unfavorite' : 'Favorite'}
                        >
                          <Star fill={wp.is_favorite ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn xs"
                          onClick={() => void toggleHideWallpaper(wp.id)}
                          aria-label={hidden ? `Show ${wp.title} in rotation` : `Hide ${wp.title} from rotation`}
                          data-tip={hidden ? 'Show in rotation' : 'Hide from rotation'}
                        >
                          {hidden ? <Eye /> : <EyeOff />}
                        </button>
                        <button
                          type="button"
                          className="icon-btn xs is-danger"
                          onClick={() => setDeleteTarget(wp)}
                          aria-label={`Delete ${wp.title}`}
                          data-tip="Delete"
                        >
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="wall-meta tiny muted">
            <span>
              {wallpapers.length} wallpaper{wallpapers.length === 1 ? '' : 's'} · {customCount} yours · {visibleCount} in rotation
            </span>
          </div>
        </section>

        {/* ------------------------- side controls ------------------------- */}
        <aside className="wall-side scroll-y">
          <div className="wall-side-block">
            <div className="wall-side-head">
              <h3 className="wall-side-title">
                <RotateCcw size={14} /> Rotation
              </h3>
            </div>
            <Segmented<WallpaperRotation>
              value={settings.rotation}
              label="Wallpaper rotation"
              options={ROTATION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              onChange={(v) => void setWallpaperRotation(v)}
              className="wall-rot-seg"
            />
            <div className="wall-side-hint">{currentRotation.hint}.</div>
            {settings.rotation === 'newtab' && (
              <div className="wall-side-note">
                <Info size={12} /> Rotation advances on each new tab you open.
              </div>
            )}
          </div>

          <div className="divider" />

          <div className="wall-side-block">
            <div className="wall-side-head">
              <h3 className="wall-side-title">
                <SlidersHorizontal size={14} /> Adjustments
              </h3>
              <button type="button" className="link-btn" onClick={resetAdjustments}>
                Reset
              </button>
            </div>
            <div className="wall-adj">
              <RangeField
                label="Blur"
                value={adjustments.blur}
                min={0}
                max={20}
                step={1}
                display={`${adjustments.blur}px`}
                onChange={(v) => patchAdjustments({ blur: v })}
              />
              <RangeField
                label="Brightness"
                value={adjustments.dim}
                min={-40}
                max={40}
                step={1}
                display={`${adjustments.dim > 0 ? '+' : ''}${adjustments.dim}`}
                onChange={(v) => patchAdjustments({ dim: v })}
              />
              <RangeField
                label="Contrast"
                value={adjustments.contrast}
                min={80}
                max={130}
                step={1}
                display={`${adjustments.contrast}%`}
                onChange={(v) => patchAdjustments({ contrast: v })}
              />
              <RangeField
                label="Vignette"
                value={adjustments.vignette}
                min={0}
                max={80}
                step={1}
                display={`${adjustments.vignette}%`}
                onChange={(v) => patchAdjustments({ vignette: v })}
              />
            </div>
            <div className="wall-side-hint">
              A gentle vignette and slightly dimmed image keep the clock and cards comfortable to read. Changes preview live behind
              this window.
            </div>
          </div>

          <div className="divider" />

          <div className="wall-side-block">
            <div className="wall-side-head">
              <h3 className="wall-side-title">Tips</h3>
            </div>
            <ul className="wall-tips">
              <li>
                <Star size={12} /> Favorite wallpapers are preferred as the fallback when a scene is hidden or unavailable.
              </li>
              <li>
                <EyeOff size={12} /> Hidden wallpapers stay in your library but are skipped during rotation.
              </li>
              <li>
                <SlidersHorizontal size={12} /> Adjustments apply on top of every wallpaper and are saved with your settings.
              </li>
            </ul>
          </div>
        </aside>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title={`Delete “${deleteTarget.title || 'Untitled'}”?`}
          message={
            deleteTarget.is_custom === 1 ? (
              <>
                This removes the wallpaper and permanently deletes its image file from local storage. This can’t be undone.
              </>
            ) : (
              <>
                This removes the wallpaper from your library and rotation. Nook’s bundled starter image stays available on disk.
              </>
            )
          }
          confirmLabel="Delete wallpaper"
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </Modal>
  );
}
