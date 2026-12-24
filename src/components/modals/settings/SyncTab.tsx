import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileKey2,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { useApp } from '../../../app/store';
import { MIN_PASSPHRASE_LENGTH, validatePassphrase, vaultFingerprint } from '../../../shared/vault';
import { ConfirmDialog, Modal, Spinner } from '../../ui';
import { SettingsPage, SettingsSection } from './parts';

type ConfirmKind = 'forget';

export function SyncTab() {
  const sync = useApp((s) => s.sync);
  const rt = useApp((s) => s.syncRuntime);
  const initSync = useApp((s) => s.initSync);
  const createVault = useApp((s) => s.createVault);
  const unlockVault = useApp((s) => s.unlockVault);
  const lockVault = useApp((s) => s.lockVault);
  const exportVaultFile = useApp((s) => s.exportVaultFile);
  const importVaultFile = useApp((s) => s.importVaultFile);
  const forgetLocalVault = useApp((s) => s.forgetLocalVault);
  const toast = useApp((s) => s.toast);

  const [passphrase, setPassphrase] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [hint, setHint] = useState(sync.hint);
  const [showPass, setShowPass] = useState(false);
  const [fingerprint, setFingerprint] = useState('');
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null);
  const [importFile, setImportFile] = useState<{ name: string; text: string } | null>(null);
  const [importPass, setImportPass] = useState('');
  const [importShow, setImportShow] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!rt.loaded) void initSync();
  }, [rt.loaded, initSync]);

  useEffect(() => {
    let cancelled = false;
    if (!sync.salt) {
      setFingerprint('');
      return;
    }
    void vaultFingerprint(sync.salt).then((fp) => {
      if (!cancelled) setFingerprint(fp);
    });
    return () => {
      cancelled = true;
    };
  }, [sync.salt]);

  const hasVault = Boolean(sync.salt && sync.keyCheck);
  const unlocked = rt.unlocked;
  const busy = rt.busy;
  const errorText = rt.error;

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    const pError = validatePassphrase(passphrase);
    if (pError) {
      toast(pError, 'danger');
      return;
    }
    if (passphrase !== confirmPass) {
      toast('The passphrases don’t match.', 'danger');
      return;
    }
    const ok = await createVault(passphrase, hint);
    if (ok) {
      setPassphrase('');
      setConfirmPass('');
    }
  };

  const handleUnlock = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await unlockVault(passphrase);
    if (ok) setPassphrase('');
  };

  const doForget = async () => {
    if (busy !== null) return;
    setConfirm(null);
    await forgetLocalVault();
    setPassphrase('');
    setConfirmPass('');
  };

  const handleFilePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      toast('That file is too large to be a Nook vault.', 'danger');
      return;
    }
    try {
      const text = await file.text();
      setImportFile({ name: file.name, text });
      setImportPass('');
      setImportError(null);
      setImportShow(false);
    } catch {
      toast('Could not read that file.', 'danger');
    }
  };

  const handleImportConfirm = async () => {
    if (!importFile || busy !== null) return;
    if (!importPass) {
      setImportError('Enter the passphrase for this vault file.');
      return;
    }
    setImportError(null);
    const ok = await importVaultFile(importFile.text, importPass);
    if (ok) {
      setImportFile(null);
      setImportPass('');
    } else {
      setImportError('That passphrase didn’t work, or the file isn’t a valid Nook vault.');
    }
  };

  return (
    <SettingsPage
      title="Encrypted Backup"
      desc="Create a passphrase-protected vault and export encrypted .nookvault backups that only you can open. Everything stays on this device — no account or network connection is needed."
    >
      {/* ---------------------------- Encryption vault --------------------------- */}
      <SettingsSection
        title="Encryption vault"
        icon={<KeyRound size={15} />}
        desc="One passphrase protects everything. It is never sent anywhere and cannot be recovered — keep it safe."
        action={
          hasVault ? (
            <span className={`syn-badge ${unlocked ? 'is-ok' : 'is-muted'}`}>
              {unlocked ? <Unlock size={11} /> : <Lock size={11} />} {unlocked ? 'Unlocked' : 'Locked'}
            </span>
          ) : (
            <span className="syn-badge is-muted">
              <KeyRound size={11} /> Not set up
            </span>
          )
        }
      >
        {errorText && (
          <div className="syn-alert is-danger" role="alert">
            <AlertTriangle size={15} />
            <span className="grow">{errorText}</span>
          </div>
        )}

        {hasVault && unlocked && (
          <div className="syn-unlocked">
            <div className="syn-unlocked-icon">
              <ShieldCheck size={22} />
            </div>
            <div className="grow">
              <div className="syn-unlocked-title">Your vault is unlocked for this browser session</div>
              <div className="syn-unlocked-desc">
                {sync.hint ? (
                  <>
                    Reminder: <strong>{sync.hint}</strong>
                  </>
                ) : (
                  'The derived key is held only in memory (chrome.storage.session) and is cleared when the browser closes or you lock it.'
                )}
              </div>
              <div className="syn-unlocked-meta">
                {fingerprint && (
                  <span className="syn-fp" title="Short fingerprint of this vault’s salt — compare it across devices">
                    Vault ID {fingerprint}
                  </span>
                )}
                <span className="row gap-4">
                  <span className="syn-dot is-on" /> AES-256-GCM · PBKDF2 {sync.kdfIterations.toLocaleString('en-US')} rounds
                </span>
              </div>
            </div>
            <div className="syn-unlocked-actions">
              <button type="button" className="btn btn-sm" onClick={() => void lockVault()}>
                <Lock size={13} /> Lock now
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost is-danger-text"
                onClick={() => setConfirm('forget')}
                title="Forget this device’s vault key and start or join a different vault"
              >
                Use a different vault…
              </button>
            </div>
          </div>
        )}

        {hasVault && !unlocked && (
          <form className="syn-form" onSubmit={handleUnlock}>
            <div className="syn-locked-head">
              <span className="syn-locked-icon">
                <Lock size={17} />
              </span>
              <div className="grow">
                <div className="syn-locked-title">Vault locked</div>
                <div className="tiny muted">
                  {sync.hint ? (
                    <>
                      Reminder: <strong className="syn-hint">{sync.hint}</strong>
                    </>
                  ) : (
                    'Enter your passphrase to unlock encrypted backup export for this browser session.'
                  )}
                </div>
              </div>
            </div>
            <div className="field">
              <label htmlFor="syn-unlock-pass">Vault passphrase</label>
              <div className="syn-pass-field">
                <input
                  id="syn-unlock-pass"
                  className="input"
                  type={showPass ? 'text' : 'password'}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Your vault passphrase"
                  autoComplete="current-password"
                  aria-label="Vault passphrase"
                  autoFocus
                />
                <button
                  type="button"
                  className="syn-pass-toggle"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                >
                  {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
            <div className="syn-actions">
              <button type="submit" className="btn btn-primary" disabled={!passphrase || busy !== null}>
                {busy === 'unlock' ? <Spinner size={12} /> : <Unlock size={14} />} Unlock vault
              </button>
            </div>
          </form>
        )}

        {!hasVault && !unlocked && (
          <form className="syn-form" onSubmit={handleCreate}>
            <div className="syn-pass-grid">
              <div className="field">
                <label htmlFor="syn-new-pass">Create a passphrase</label>
                <div className="syn-pass-field">
                  <input
                    id="syn-new-pass"
                    className="input"
                    type={showPass ? 'text' : 'password'}
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder={`At least ${MIN_PASSPHRASE_LENGTH} characters`}
                    autoComplete="new-password"
                    aria-label="New vault passphrase"
                    autoFocus
                  />
                  <button
                    type="button"
                    className="syn-pass-toggle"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                  >
                    {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <div className="field">
                <label htmlFor="syn-new-pass-2">Confirm passphrase</label>
                <input
                  id="syn-new-pass-2"
                  className="input"
                  type={showPass ? 'text' : 'password'}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder="Type it again"
                  autoComplete="new-password"
                  aria-label="Confirm vault passphrase"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="syn-new-hint">Reminder (optional — stored unencrypted in the vault header)</label>
              <input
                id="syn-new-hint"
                className="input"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="e.g. my usual long phrase + the year"
                maxLength={80}
                autoComplete="off"
              />
            </div>
            <div className="syn-actions">
              <button type="submit" className="btn btn-primary" disabled={!passphrase || !confirmPass || busy !== null}>
                {busy === 'create' ? <Spinner size={12} /> : <KeyRound size={14} />} Create encrypted vault
              </button>
              <span className="tiny muted">Deriving the key takes a moment (PBKDF2, 600,000 rounds).</span>
            </div>
            <div className="syn-fineprint">
              Creating a vault doesn’t upload anything by itself. Once unlocked, you can download an encrypted
              <code>.nookvault</code> file and store it wherever you trust to move your data between devices.
            </div>
          </form>
        )}
      </SettingsSection>

      {/*
        TODO(login + drive sync): Google account login and Google Drive sync are
        intentionally deferred to a later release. Add the sign-in / Drive
        controls here when they return. The encrypted cloud sync engine is still
        available in `src/app/store/sync.ts`, `src/app/drive.ts` and
        `src/app/googleAuth.ts`, but its UI is disabled and startup auto-sync /
        seamless watchers are commented out in `initSync`.
      */}

      {/* --------------------------- Encrypted vault file ------------------------- */}
      <SettingsSection
        title="Encrypted vault file"
        icon={<FileKey2 size={15} />}
        desc="No account needed: download a passphrase-protected .nookvault file and import it on another device to move everything safely."
      >
        <div className="dat-export-grid syn-file-grid">
          <div className="dat-export-card">
            <span className="dat-export-icon">
              <Download size={20} />
            </span>
            <div className="grow">
              <div className="dat-export-title">Download encrypted vault</div>
              <div className="dat-export-desc">
                Exports every table as an AES-256-GCM encrypted <code>.nookvault</code> file. Only someone with your passphrase can
                decrypt it.
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void exportVaultFile()}
              disabled={!unlocked || busy !== null}
            >
              {unlocked ? <Download size={14} /> : <Lock size={14} />} {unlocked ? 'Download .nookvault' : 'Unlock vault to export'}
            </button>
          </div>
          <div className="dat-export-card">
            <span className="dat-export-icon">
              <Upload size={20} />
            </span>
            <div className="grow">
              <div className="dat-export-title">Import encrypted vault</div>
              <div className="dat-export-desc">
                Choose a <code>.nookvault</code> file and enter its passphrase. Importing replaces the data and vault key on this
                device.
              </div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy === 'import'}
            >
              {busy === 'import' ? <Spinner size={12} /> : <Upload size={14} />} Import .nookvault file…
            </button>
          </div>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".nookvault,.json,application/json"
          className="sr-only"
          onChange={(e) => void handleFilePicked(e)}
          aria-label="Choose encrypted vault file"
        />
        <div className="syn-fineprint">
          Vault files are self-contained: the random salt and IV live in the header, and the backup itself is encrypted. Keep your
          passphrase somewhere safe — a lost passphrase means the file cannot be recovered.
        </div>
      </SettingsSection>

      {/* ------------------------------ How it works ------------------------------ */}
      <SettingsSection title="How encryption works" icon={<ShieldCheck size={15} />}>
        <div className="syn-spec-grid">
          <div className="syn-spec">
            <div className="syn-spec-label">Cipher</div>
            <div className="syn-spec-value">AES-256-GCM</div>
            <div className="syn-spec-desc">Authenticated encryption with a fresh random 96-bit IV every time a vault is sealed.</div>
          </div>
          <div className="syn-spec">
            <div className="syn-spec-label">Key derivation</div>
            <div className="syn-spec-value">PBKDF2-SHA-256</div>
            <div className="syn-spec-desc">600,000 rounds with a random 128-bit salt per vault.</div>
          </div>
          <div className="syn-spec">
            <div className="syn-spec-label">Backup format</div>
            <div className="syn-spec-value">.nookvault</div>
            <div className="syn-spec-desc">A self-contained encrypted file — store it on any drive, USB stick or chat you trust.</div>
          </div>
          <div className="syn-spec">
            <div className="syn-spec-label">Key lifetime</div>
            <div className="syn-spec-value">Memory only</div>
            <div className="syn-spec-desc">The derived key lives in session storage and disappears when the browser closes or you lock.</div>
          </div>
        </div>
        <ul className="syn-privacy-list">
          <li>
            <CheckCircle2 size={13} /> Zero knowledge: your passphrase and derived key never leave this device, and Nook has no server.
          </li>
          <li>
            <CheckCircle2 size={13} /> The <code>.nookvault</code> file contains only ciphertext plus the public KDF/cipher header — no
            titles, notes or settings are readable without your passphrase.
          </li>
          <li>
            <CheckCircle2 size={13} /> Encrypted backups are portable between devices and browsers; import one on any device with the
            same passphrase to restore everything.
          </li>
          <li>
            <CheckCircle2 size={13} /> Custom wallpaper images stay in this browser’s OPFS and are not part of the encrypted backup.
          </li>
        </ul>
      </SettingsSection>

      {/* -------------------------------- Dialogs -------------------------------- */}
      {confirm === 'forget' && (
        <ConfirmDialog
          title="Use a different vault on this device?"
          message={
            <>
              Nook forgets this device’s vault key, backup metadata and reminder, then locks the vault. <strong>Local data stays</strong>{' '}
              on this device — you’ll need the passphrase to unlock or import a vault again.
            </>
          }
          confirmLabel="Forget vault key"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={() => void doForget()}
        />
      )}

      {importFile && (
        <Modal
          title="Import encrypted vault file"
          subtitle={importFile.name}
          icon={<FileKey2 />}
          size="sm"
          onClose={() => {
            if (busy === 'import') return;
            setImportFile(null);
            setImportPass('');
            setImportError(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setImportFile(null);
                  setImportPass('');
                  setImportError(null);
                }}
                disabled={busy === 'import'}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleImportConfirm()}
                disabled={busy === 'import' || !importPass}
              >
                {busy === 'import' ? <Spinner size={12} /> : <Unlock size={14} />} Decrypt &amp; restore
              </button>
            </>
          }
        >
          <div className="modal-body pad syn-import-body">
            <div className="confirm-msg">
              Enter the passphrase for <strong>{importFile.name}</strong>. Importing replaces the data and vault key on this device
              with the contents of the file.
            </div>
            <div className="field">
              <label htmlFor="syn-import-pass">Vault passphrase</label>
              <div className="syn-pass-field">
                <input
                  id="syn-import-pass"
                  className="input"
                  type={importShow ? 'text' : 'password'}
                  value={importPass}
                  onChange={(e) => {
                    setImportPass(e.target.value);
                    setImportError(null);
                  }}
                  placeholder="Passphrase used when the vault was created"
                  autoComplete="current-password"
                  autoFocus
                  disabled={busy === 'import'}
                />
                <button
                  type="button"
                  className="syn-pass-toggle"
                  onClick={() => setImportShow((v) => !v)}
                  aria-label={importShow ? 'Hide passphrase' : 'Show passphrase'}
                >
                  {importShow ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
            {importError && (
              <div className="syn-alert is-danger" role="alert">
                <AlertTriangle size={14} />
                <span className="grow">{importError}</span>
              </div>
            )}
            <div className="syn-fineprint">
              Decryption happens entirely on this device. Nothing from the file is uploaded anywhere.
            </div>
          </div>
        </Modal>
      )}
    </SettingsPage>
  );
}
