// The Install RITHI dialog (FRS-307), opened from the account menu.
// Two ways in, as the user chose ("Both"): the browser's own install, which
// keeps the app on the live version with no download; and installer files for
// whoever needs something to hand out or a device whose browser cannot install.
import { useEffect, useState } from 'react';
import { Modal } from './ui/ui';
import { safeUrl } from '../lib/safeUrl';
import {
  INSTALLER_FILES, canPromptInstall, detectPlatform, onInstallChange, promptInstall, runningInstalled,
} from '../lib/install';

export function InstallDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [, setTick] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => onInstallChange(() => setTick((n) => n + 1)), []);
  const platform = detectPlatform();
  const installed = runningInstalled();
  const canPrompt = canPromptInstall();

  const install = async () => {
    const ok = await promptInstall();
    setResult(ok ? 'Installed. RITHI is now on this device as an app — open it from the Start menu, Dock or home screen.' : 'Not installed. You can try again at any time.');
  };

  const files = [INSTALLER_FILES.windows, INSTALLER_FILES.mac, INSTALLER_FILES.android];
  const mine = platform === 'windows' ? INSTALLER_FILES.windows : platform === 'mac' ? INSTALLER_FILES.mac
    : platform === 'android' ? INSTALLER_FILES.android : null;

  return (
    <Modal open={open} onClose={onClose} title="Install RITHI" width={560}>
      <div className="install-dialog">
        {installed ? (
          <p><b>You are already using the installed app.</b> It always opens the latest version — nothing to update by hand.</p>
        ) : (
          <>
            <h4>On this device</h4>
            {canPrompt ? (
              <>
                <p>Adds RITHI to this {platform === 'android' ? 'phone' : 'computer'} as an app, with its own icon and window. It always opens the latest version.</p>
                <button className="btn btn-primary" onClick={() => void install()}>📲 Install RITHI</button>
              </>
            ) : platform === 'ios' ? (
              <ol>
                <li>Open RITHI in <b>Safari</b>.</li>
                <li>Tap the <b>Share</b> button (the square with an arrow).</li>
                <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
              </ol>
            ) : (
              <p className="muted">This browser has not offered to install RITHI. In <b>Chrome</b> or <b>Edge</b>, use the install icon at the right of the address bar, or the browser menu → <b>Install RITHI</b>. Or use an installer file below.</p>
            )}
            {result && <p className="install-result">{result}</p>}
          </>
        )}

        <h4>Installer files</h4>
        <p className="muted">For handing out, or for a device whose browser cannot install apps. Each one opens the live RITHI, so it never needs updating.</p>
        <ul className="install-files">
          {files.map((f) => (
            <li key={f.file}>
              <a href={safeUrl(f.url)} rel="noopener noreferrer" className={f === mine ? 'install-mine' : undefined}>⬇ {f.label}</a>
              {f === mine && <span className="muted"> — this device</span>}
            </li>
          ))}
        </ul>
        <p className="muted small">
          Windows may warn that the publisher is unknown (choose <b>More info → Run anyway</b>); a Mac may ask you to open it from <b>System Settings → Privacy &amp; Security</b>; Android asks you to allow installing from this source. iPhone and iPad install from Safari as above — there is no file for them.
        </p>
      </div>
    </Modal>
  );
}
