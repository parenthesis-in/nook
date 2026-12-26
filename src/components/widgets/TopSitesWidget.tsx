import { useCallback, useEffect, useState } from 'react';
import { Compass, ExternalLink, Lock, RefreshCw } from 'lucide-react';
import { useApp } from '../../app/store';
import { isExtension, prettyHost } from '../../app/platform';
import { hueForString, monogramFor } from '../../app/browser';

const MAX_SITES = 6;

interface TopSite {
  url: string;
  title: string;
}

async function readTopSites(): Promise<TopSite[]> {
  if (!isExtension || !chrome.topSites?.get) {
    throw new Error('unavailable');
  }
  const sites = await chrome.topSites.get();
  const seen = new Set<string>();
  const clean: TopSite[] = [];
  for (const site of sites ?? []) {
    if (!site || typeof site.url !== 'string') continue;
    if (!/^https?:\/\//i.test(site.url)) continue;
    const key = site.url.replace(/\/+$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({ url: site.url, title: (site.title || '').trim() || prettyHost(site.url) });
    if (clean.length >= MAX_SITES) break;
  }
  return clean;
}

/**
 * Frequently visited pages — reads Chrome's local top-sites list through the
 * narrow `topSites` permission. The list never leaves this device and the
 * widget never fetches favicons or page data over the network.
 */
export function TopSitesWidget() {
  const openUrl = useApp((s) => s.openUrl);
  const [sites, setSites] = useState<TopSite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await readTopSites();
      setSites(next);
    } catch (err) {
      setSites([]);
      const message = err instanceof Error ? err.message : String(err);
      setError(message === 'unavailable' ? 'unavailable' : 'failed');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  return (
    <section className="widget glass freq-widget" aria-label="Frequently visited pages" data-widget="topSites">
      <div className="widget-head">
        <span className="widget-icon">
          <Compass />
        </span>
        <div className="grow">
          <div className="widget-title">Frequently visited</div>
          <div className="widget-sub">Chrome top sites · on-device</div>
        </div>
        <button
          type="button"
          className="icon-btn sm"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh frequently visited pages"
          data-tip="Refresh"
          data-tip-pos="left"
        >
          <RefreshCw className={loading ? 'spin' : undefined} />
        </button>
      </div>

      {loading && sites.length === 0 ? (
        <div className="freq-loading">
          <span className="spinner-dot" /> Reading top sites…
        </div>
      ) : error ? (
        <div className="widget-empty freq-empty">
          <Compass />
          <div className="empty-title">Frequently visited pages</div>
          <div className="empty-desc">
            {error === 'unavailable'
              ? 'Chrome’s top sites are read locally when Nook runs as the installed extension. Nothing is uploaded.'
              : 'Couldn’t read Chrome’s top sites right now. Try refreshing in a moment.'}
          </div>
        </div>
      ) : sites.length === 0 ? (
        <div className="widget-empty freq-empty">
          <Compass />
          <div className="empty-title">No top sites yet</div>
          <div className="empty-desc">
            Browse the web for a bit and Chrome’s most visited pages will appear here — read locally and never uploaded.
          </div>
        </div>
      ) : (
        <div className="freq-rows" role="list">
          {sites.map((site) => (
            <button
              key={site.url}
              type="button"
              className="freq-row"
              role="listitem"
              onClick={() => void openUrl(site.url)}
              title={`${site.title} — ${site.url}`}
            >
              <span
                className="freq-mono"
                style={{ background: `hsl(${hueForString(site.url)} 34% 42%)` }}
                aria-hidden="true"
              >
                {monogramFor(site.title, site.url)}
              </span>
              <span className="freq-main">
                <span className="freq-title truncate">{site.title}</span>
                <span className="freq-host truncate">{prettyHost(site.url)}</span>
              </span>
              <ExternalLink className="freq-open" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <div className="widget-foot">
        <span className="row" style={{ gap: 5 }}>
          <Lock size={12} /> On-device top sites
        </span>
        <span className="tiny muted">{sites.length > 0 ? `Top ${sites.length}` : 'Chrome top sites'}</span>
      </div>
    </section>
  );
}
