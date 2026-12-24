import { useEffect, useState } from 'react';
import {
  Activity,
  CloudSun,
  Database,
  Info,
  KeyRound,
  Leaf,
  Palette,
  Settings as SettingsIcon,
  Shield,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import { useApp } from '../../app/store';
import { Modal } from '../ui';
import { AboutTab } from './settings/AboutTab';
import { AppearanceTab } from './settings/AppearanceTab';
import { BalanceTab } from './settings/BalanceTab';
import { BlockerTab } from './settings/BlockerTab';
import { DataTab } from './settings/DataTab';
import { SyncTab } from './settings/SyncTab';
import { FocusTab } from './settings/FocusTab';
import { GeneralTab } from './settings/GeneralTab';
import { MetricsTab } from './settings/MetricsTab';
import { WeatherTab } from './settings/WeatherTab';

type SettingsTabId = 'general' | 'appearance' | 'focus' | 'blocker' | 'balance' | 'weather' | 'metrics' | 'sync' | 'data' | 'about';

interface TabDef {
  id: SettingsTabId;
  label: string;
  desc: string;
  icon: React.ReactNode;
  group: 'basics' | 'focus' | 'data';
}

const TABS: TabDef[] = [
  { id: 'general', label: 'General', desc: 'Profile, clock, day rollover, search', icon: <SlidersHorizontal />, group: 'basics' },
  { id: 'appearance', label: 'Appearance', desc: 'Theme, fonts, wallpapers, widgets', icon: <Palette />, group: 'basics' },
  { id: 'focus', label: 'Focus', desc: 'Daily goal, timer, deep-work aids', icon: <Target />, group: 'focus' },
  { id: 'blocker', label: 'Focus Blocker', desc: 'Redirect distracting sites', icon: <Shield />, group: 'focus' },
  { id: 'balance', label: 'Balance Mode', desc: 'Quiet hours & evening boundary', icon: <Leaf />, group: 'focus' },
  { id: 'weather', label: 'Weather', desc: 'Optional top-bar conditions', icon: <CloudSun />, group: 'data' },
  { id: 'metrics', label: 'Metrics', desc: 'Track numbers & JSON feeds', icon: <Activity />, group: 'data' },
  // TODO(login + drive sync): account login and Google Drive sync will be added
  // later. Until then this tab hosts the local encrypted vault + .nookvault files.
  { id: 'sync', label: 'Encrypted Backup', desc: 'Vault key & encrypted files', icon: <KeyRound />, group: 'data' },
  { id: 'data', label: 'Data & backups', desc: 'Export, import, CSV, reset', icon: <Database />, group: 'data' },
  { id: 'about', label: 'About', desc: 'Engine, storage, health, privacy', icon: <Info />, group: 'data' },
];

const GROUP_LABELS: { id: TabDef['group']; label: string }[] = [
  { id: 'basics', label: 'Basics' },
  { id: 'focus', label: 'Focus & calm' },
  { id: 'data', label: 'Data & info' },
];

function isSettingsTab(tab: string | null): tab is SettingsTabId {
  return Boolean(tab && TABS.some((t) => t.id === tab));
}

function tabIcon(id: SettingsTabId): React.ReactNode {
  return TABS.find((t) => t.id === id)?.icon ?? <SettingsIcon />;
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const modalTab = useApp((s) => s.modalTab);
  const [tab, setTab] = useState<SettingsTabId>(() => (isSettingsTab(modalTab) ? modalTab : 'general'));

  // If the store asks for a specific tab while the modal is already open, follow it.
  useEffect(() => {
    if (isSettingsTab(modalTab) && modalTab !== tab) setTab(modalTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalTab]);

  const navigate = (next: string) => {
    if (isSettingsTab(next)) setTab(next);
  };

  const current = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <Modal
      title="Settings"
      subtitle={current.desc}
      icon={tabIcon(tab)}
      onClose={onClose}
      size="xl"
      bodyClass="settings-body"
    >
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {GROUP_LABELS.map((group) => (
            <div key={group.id} className="settings-nav-group">
              <div className="settings-nav-label">{group.label}</div>
              {TABS.filter((t) => t.group === group.id).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`settings-nav-item ${tab === t.id ? 'is-active' : ''}`}
                  onClick={() => setTab(t.id)}
                  aria-current={tab === t.id ? 'page' : undefined}
                >
                  <span className="settings-nav-icon">{t.icon}</span>
                  <span className="grow">
                    <span className="settings-nav-name">{t.label}</span>
                    <span className="settings-nav-desc">{t.desc}</span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="settings-content scroll-y" role="tabpanel" aria-label={current.label}>
          {tab === 'general' && <GeneralTab />}
          {tab === 'appearance' && <AppearanceTab />}
          {tab === 'focus' && <FocusTab onNavigate={navigate} />}
          {tab === 'blocker' && <BlockerTab />}
          {tab === 'balance' && <BalanceTab />}
          {tab === 'weather' && <WeatherTab />}
          {tab === 'metrics' && <MetricsTab />}
          {tab === 'sync' && <SyncTab />}
          {tab === 'data' && <DataTab />}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
    </Modal>
  );
}
