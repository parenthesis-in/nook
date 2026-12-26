import {
  ArrowDown,
  ArrowUp,
  Check,
  Compass,
  Eye,
  Hourglass,
  Image as ImageIcon,
  LayoutGrid,
  ListTodo,
  Palette,
  Rocket,
  StickyNote,
  Timer,
  Type,
  Volume2,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { ACCENTS, FONT_PAIRS, WIDGET_META } from '../../../shared/defaults';
import type { WidgetId } from '../../../shared/types';
import { Segmented, Switch, ToggleRow } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

const WIDGET_ICONS: Record<WidgetId, React.ReactNode> = {
  tasks: <ListTodo size={16} />,
  focusTimer: <Timer size={16} />,
  topSites: <Compass size={16} />,
  notes: <StickyNote size={16} />,
  countdowns: <Hourglass size={16} />,
  soundscapes: <Volume2 size={16} />,
  tabGroups: <Rocket size={16} />,
};

const WIDGET_ORDER: WidgetId[] = ['tasks', 'focusTimer', 'topSites', 'notes', 'countdowns', 'soundscapes', 'tabGroups'];

export function AppearanceTab() {
  const layout = useApp((s) => s.settings.layout);
  const activeWallpaper = useApp((s) => s.activeWallpaper);
  const wallpaperRotation = useApp((s) => s.settings.wallpaper.rotation);
  const updateSetting = useApp((s) => s.updateSetting);
  const toggleWidgetVisible = useApp((s) => s.toggleWidgetVisible);
  const setWidgetRail = useApp((s) => s.setWidgetRail);
  const moveWidgetOrder = useApp((s) => s.moveWidgetOrder);
  const setModal = useApp((s) => s.setModal);

  const accentKeys = Object.keys(ACCENTS) as (keyof typeof ACCENTS)[];
  const fontKeys = Object.keys(FONT_PAIRS) as (keyof typeof FONT_PAIRS)[];

  const railIds = (rail: 'left' | 'right') =>
    [...WIDGET_ORDER]
      .filter((id) => (layout.widgets[id]?.rail ?? 'right') === rail)
      .sort((a, b) => (layout.widgets[a]?.order ?? 99) - (layout.widgets[b]?.order ?? 99) || a.localeCompare(b));

  const leftIds = railIds('left');
  const rightIds = railIds('right');
  const visibleCount = WIDGET_ORDER.filter((id) => layout.widgets[id]?.visible).length;

  const updateLayout = (patch: Partial<typeof layout>) => void updateSetting('layout', patch);

  return (
    <SettingsPage
      title="Appearance"
      desc="Accent palette, typography, wallpaper mood, readability and which widgets sit on your home screen rails."
    >
      <SettingsSection title="Accent palette" icon={<Palette size={15} />} desc="Recolors highlights, buttons, toggles and the focus ring across Nook.">
        <div className="stg-accents" role="group" aria-label="Accent palette">
          {accentKeys.map((key) => {
            const a = ACCENTS[key];
            const active = layout.accent === key;
            return (
              <button
                key={key}
                type="button"
                className={`stg-accent ${active ? 'is-active' : ''}`}
                onClick={() => updateLayout({ accent: key })}
                aria-pressed={active}
              >
                <span className="stg-accent-swatches" aria-hidden="true">
                  {a.swatch.map((hex, i) => (
                    <span key={i} style={{ background: hex }} />
                  ))}
                </span>
                <span className="stg-accent-name">{a.name}</span>
                {active && (
                  <span className="stg-accent-check">
                    <Check size={12} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection title="Font pairing" icon={<Type size={15} />} desc="Changes the clock/display face and the quote face. Body text stays highly readable.">
        <div className="stg-fonts" role="group" aria-label="Font pairing">
          {fontKeys.map((key) => {
            const f = FONT_PAIRS[key];
            const active = layout.fontPair === key;
            return (
              <button
                key={key}
                type="button"
                className={`stg-font ${active ? 'is-active' : ''}`}
                onClick={() => updateLayout({ fontPair: key })}
                aria-pressed={active}
              >
                <span className="stg-font-sample" style={{ fontFamily: f.display }} aria-hidden="true">
                  Aa
                </span>
                <span className="grow">
                  <span className="stg-font-name">{f.name}</span>
                  <span className="stg-font-desc">{f.description}</span>
                  <span className="stg-font-quote" style={{ fontFamily: f.quote }}>
                    Quiet minds think clearly.
                  </span>
                </span>
                {active && (
                  <span className="stg-accent-check">
                    <Check size={12} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </SettingsSection>

      <SettingsSection title="Wallpaper" icon={<ImageIcon size={15} />}>
        <div className="stg-wall-row">
          <div className="stg-wall-thumb" style={activeWallpaper ? undefined : { opacity: 0.4 }} aria-hidden="true">
            <ImageIcon size={18} />
          </div>
          <div className="grow">
            <div className="switch-title">{activeWallpaper?.title || 'No wallpaper selected'}</div>
            <div className="switch-desc">
              Rotation is set to <strong>{wallpaperRotation}</strong>. Browse starters, upload your own
              images, and fine-tune blur, brightness, contrast and vignette.
            </div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setModal('wallpapers')}>
            <ImageIcon /> Wallpapers…
          </button>
        </div>
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow
          title="Quick wallpaper button"
          desc="Show a small image button in the top bar that opens the wallpaper library directly."
          checked={layout.wallpaperQuickButton}
          onChange={(v) => updateLayout({ wallpaperQuickButton: v })}
        />
      </SettingsSection>

      <SettingsSection title="Readability" icon={<Eye size={15} />}>
        <ToggleRow
          title="High-contrast mode"
          desc="Boosts text contrast, strengthens panel borders and deepens glass backgrounds for bright wallpapers or low-light rooms."
          checked={layout.contrastBoost}
          onChange={(v) => updateLayout({ contrastBoost: v })}
        />
      </SettingsSection>

      <SettingsSection title="Home screen chrome" icon={<LayoutGrid size={15} />}>
        <ToggleRow title="Search bar" desc="Show the search pill in the top-right corner of the new tab." checked={layout.showSearch} onChange={(v) => updateLayout({ showSearch: v })} />
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow title="Quotes & mantras" desc="Show the daily quote and mantra beneath the clock." checked={layout.showQuotes} onChange={(v) => updateLayout({ showQuotes: v })} />
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow title="Metrics" desc="Show metric pills with sparklines in the top bar." checked={layout.showMetrics} onChange={(v) => updateLayout({ showMetrics: v })} />
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow title="Bottom dock" desc="Show the quick-link dock and tool buttons along the bottom edge." checked={layout.showDock} onChange={(v) => updateLayout({ showDock: v })} />
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow title="Dock labels" desc="Show a small name under each dock icon instead of tooltips only." checked={layout.showDockLabels} onChange={(v) => updateLayout({ showDockLabels: v })} disabled={!layout.showDock} />
      </SettingsSection>

      <SettingsSection
        title="Widgets"
        icon={<LayoutGrid size={15} />}
        desc="Choose which cards appear on the left and right rails of the home screen, and in what order. You can also rearrange them on the new tab by dragging a widget card anywhere it isn’t an interactive control, or by its grip handle."
        action={<span className="chip">{visibleCount} visible</span>}
      >
        <div className="stg-widgets">
          {WIDGET_ORDER.map((id) => {
            const w = layout.widgets[id] ?? { visible: false, rail: 'right' as const, order: 99 };
            const railList = w.rail === 'left' ? leftIds : rightIds;
            const idx = railList.indexOf(id);
            const meta = WIDGET_META[id];
            return (
              <div key={id} className={`stg-widget ${w.visible ? 'is-on' : ''}`}>
                <span className="stg-widget-icon">{WIDGET_ICONS[id]}</span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="row gap-6 wrap">
                    <span className="stg-widget-name">{meta.name}</span>
                    {!w.visible && <span className="chip" style={{ height: 18, padding: '0 6px', fontSize: 10 }}>hidden</span>}
                  </div>
                  <div className="stg-widget-desc">{meta.description}</div>
                </div>
                <div className="stg-widget-rail">
                  <Segmented<'left' | 'right'>
                    value={w.rail}
                    label={`${meta.name} rail`}
                    options={[
                      { value: 'left', label: 'Left' },
                      { value: 'right', label: 'Right' },
                    ]}
                    onChange={(rail) => void setWidgetRail(id, rail)}
                  />
                </div>
                <div className="stg-widget-order">
                  <button
                    type="button"
                    className="icon-btn xs"
                    onClick={() => void moveWidgetOrder(id, -1)}
                    disabled={idx <= 0}
                    aria-label={`Move ${meta.name} up`}
                    data-tip="Move earlier"
                  >
                    <ArrowUp />
                  </button>
                  <button
                    type="button"
                    className="icon-btn xs"
                    onClick={() => void moveWidgetOrder(id, 1)}
                    disabled={idx < 0 || idx >= railList.length - 1}
                    aria-label={`Move ${meta.name} down`}
                    data-tip="Move later"
                  >
                    <ArrowDown />
                  </button>
                </div>
                <Switch checked={Boolean(w.visible)} onChange={() => void toggleWidgetVisible(id)} label={`Show ${meta.name} widget`} />
              </div>
            );
          })}
        </div>
        <div className="stg-inline-note">
          Rails sit over the wallpaper on wide screens and stack beneath the clock on narrow windows. The Tasks and Focus Timer widgets are
          visible by default; add the rest whenever you want them.
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}
