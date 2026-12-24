import { useApp } from '../app/store';

export function WallpaperLayer() {
  const url = useApp((s) => s.wallpaperUrl);
  const adjustments = useApp((s) => s.settings.wallpaper.adjustments);
  const active = useApp((s) => s.activeWallpaper);
  const blur = Math.max(0, adjustments.blur);
  const brightness = Math.max(0.35, 1 + adjustments.dim / 100);
  const contrast = Math.max(0.6, adjustments.contrast / 100);
  const filter = `blur(${blur}px) brightness(${brightness.toFixed(3)}) contrast(${contrast.toFixed(3)}) saturate(1.04)`;
  const vignetteOpacity = Math.max(0, Math.min(1, adjustments.vignette / 70));
  return (
    <div className="wallpaper-layer" aria-hidden="true">
      <div
        key={url}
        className="wallpaper-img"
        style={{
          backgroundImage: `url("${url}")`,
          filter,
          inset: blur > 0 ? `-${Math.max(4, blur * 1.5)}%` : '-4%',
        }}
      />
      <div className="wallpaper-vignette" style={{ opacity: vignetteOpacity }} />
      <div className="wallpaper-grain" />
      {active?.is_custom ? <span className="sr-only">Custom wallpaper: {active.title}</span> : null}
    </div>
  );
}
