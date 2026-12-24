import {
  Clock,
  Globe,
  Moon,
  Search,
  User,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { searchUrlFor } from '../../../app/browser';
import { SEARCH_ENGINES } from '../../../shared/defaults';
import type { SearchEngineId } from '../../../shared/types';
import { Segmented, Switch, ToggleRow } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

const HOUR_LABELS = [
  '12:00 AM — midnight',
  '1:00 AM',
  '2:00 AM',
  '3:00 AM',
  '4:00 AM — night-owl default',
  '5:00 AM',
  '6:00 AM',
  '7:00 AM',
  '8:00 AM',
  '9:00 AM',
  '10:00 AM',
  '11:00 AM',
  '12:00 PM — noon',
];

export function GeneralTab() {
  const profile = useApp((s) => s.settings.profile);
  const search = useApp((s) => s.settings.search);
  const updateSetting = useApp((s) => s.updateSetting);

  const engineKeys = Object.keys(SEARCH_ENGINES) as SearchEngineId[];
  const customUrlValid = /^https?:\/\/.+/i.test(search.customUrl) && search.customUrl.includes('%s');
  const preview = searchUrlFor(search, 'quiet focus');

  return (
    <SettingsPage title="General" desc="Your name on the greeting, how the clock reads, day rollover and the search engine behind the address bar.">
      <SettingsSection title="Profile" icon={<User size={15} />}>
        <div className="field">
          <label htmlFor="stg-display-name">What should Nook call you?</label>
          <input
            id="stg-display-name"
            className="input"
            placeholder="Leave blank for a simple “Good morning”"
            value={profile.displayName}
            onChange={(e) => void updateSetting('profile', { displayName: e.target.value.slice(0, 40) })}
            maxLength={40}
            autoComplete="off"
          />
          <div className="field-hint">
            Used only in the greeting on your new tab. It never leaves this device and isn’t included in any network request.
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="Clock & calendar" icon={<Clock size={15} />}>
        <ToggleRow
          title="24-hour clock"
          desc="Show 19:45 instead of 7:45 PM."
          checked={profile.use24h}
          onChange={(v) => void updateSetting('profile', { use24h: v })}
        />
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow
          title="Show seconds"
          desc="Add a live seconds readout next to the time. Slightly more restless; off by default."
          checked={profile.showSeconds}
          onChange={(v) => void updateSetting('profile', { showSeconds: v })}
        />
        <div className="divider" style={{ margin: '2px 0' }} />
        <ToggleRow
          title="Show week number"
          desc="Add the ISO week number beside the date."
          checked={profile.showWeekNumber}
          onChange={(v) => void updateSetting('profile', { showWeekNumber: v })}
        />
        <div className="divider" style={{ margin: '2px 0' }} />
        <div className="switch-row">
          <div className="switch-text">
            <span className="switch-title">Clock weight</span>
            <span className="switch-desc">Bold is easier to read over bright skies; thin feels lighter over dark scenes.</span>
          </div>
          <Segmented<'bold' | 'thin'>
            value={profile.clockWeight}
            label="Clock weight"
            options={[
              { value: 'bold', label: 'Bold' },
              { value: 'thin', label: 'Thin' },
            ]}
            onChange={(v) => void updateSetting('profile', { clockWeight: v })}
          />
        </div>
        <div className="stg-clock-preview" aria-hidden="true">
          <span className={`stg-clock-sample ${profile.clockWeight === 'thin' ? 'is-thin' : ''}`}>
            {profile.use24h ? '19:45' : '7:45'}
            {profile.showSeconds ? ':30' : ''}
            {!profile.use24h && <em>{' '}PM</em>}
          </span>
          <span className="tiny muted">Preview</span>
        </div>
      </SettingsSection>

      <SettingsSection title="Day rollover" icon={<Moon size={15} />}>
        <div className="stg-rollover">
          <div className="grow">
            <div className="switch-title">A new day begins at</div>
            <div className="switch-desc">
              Daily focus goals, the quote of the day, stats and the “Today” task view all roll over at this hour. If you often
              work past midnight, set this to 4 AM so late sessions still count for the right day.
            </div>
          </div>
          <select
            className="select stg-rollover-select"
            value={profile.rolloverHour}
            onChange={(e) => void updateSetting('profile', { rolloverHour: Number(e.target.value) })}
            aria-label="Day rollover hour"
          >
            {HOUR_LABELS.map((label, hour) => (
              <option key={hour} value={hour}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="stg-inline-note">
          Changing the rollover hour refreshes tasks, goals and focus stats right away. Nothing is deleted.
        </div>
      </SettingsSection>

      <SettingsSection title="Search engine" icon={<Search size={15} />} desc="Used when you type a search in the top bar or in the ⌘/Ctrl+K command palette.">
        <div className="field">
          <label htmlFor="stg-engine">Default engine</label>
          <select
            id="stg-engine"
            className="select"
            value={search.engine}
            onChange={(e) => void updateSetting('search', { engine: e.target.value as SearchEngineId })}
          >
            {engineKeys.map((key) => (
              <option key={key} value={key}>
                {SEARCH_ENGINES[key].name}
              </option>
            ))}
          </select>
        </div>

        {search.engine === 'custom' && (
          <div className="field">
            <label htmlFor="stg-custom-search">Custom search URL</label>
            <input
              id="stg-custom-search"
              className="input mono"
              placeholder="https://example.com/search?q=%s"
              value={search.customUrl}
              onChange={(e) => void updateSetting('search', { customUrl: e.target.value })}
              spellCheck={false}
            />
            {!customUrlValid ? (
              <div className="field-error">Include %s where the query belongs, and start with https:// or http://.</div>
            ) : (
              <div className="field-hint">%s is replaced with your URL-encoded search terms.</div>
            )}
          </div>
        )}

        <div className="stg-search-preview">
          <Globe size={13} />
          <span className="tiny muted">A search for “quiet focus” opens</span>
          <span className="stg-search-url mono truncate" title={preview}>
            {preview}
          </span>
        </div>

        <div className="stg-inline-note">
          <Search size={12} /> Web searches are ordinary navigations to the engine you choose. Nook never proxies or records them.
        </div>
      </SettingsSection>
    </SettingsPage>
  );
}

// Referenced for feature discoverability in type checking.
void Switch;
