// ===========================================================================
// INSTALLING RITHI AS AN APP (FRS-307; the user, 2026-12-24: "Add a Desktop
// Installer + Mobile Installer", and asked how: "Both" -- the browser's own
// install AND installer files).
//
// The browser offers its install prompt ONCE, early, as `beforeinstallprompt`;
// a dialog opened later would miss it. So it is caught here, from main.tsx,
// before React renders, and kept until somebody presses Install.
//
// Nothing here caches the app: there is no service worker, so an installed
// copy loads the live site exactly as a tab does and every release reaches it.
// ===========================================================================

/** The browser's install prompt (Chrome, Edge, Samsung Internet, Android). */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

/** Call once, before the app renders. */
export function captureInstallPrompt(): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();                       // our button asks, not the browser's bar
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
}

export function onInstallChange(f: () => void): () => void {
  listeners.add(f);
  return () => { listeners.delete(f); };
}

export function canPromptInstall(): boolean { return deferred !== null; }

/** Show the browser's own install dialog. True if the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  await e.prompt();
  const { outcome } = await e.userChoice;
  deferred = null;                            // a prompt can be used only once
  notify();
  return outcome === 'accepted';
}

/** Already running as an installed app (its own window, no browser bar). */
export function runningInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches
    || window.matchMedia?.('(display-mode: window-controls-overlay)').matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const desktopShell = /\bRITHI-Desktop\//.test(navigator.userAgent);
  return !!(standalone || iosStandalone || desktopShell);
}

export type Platform = 'ios' | 'android' | 'windows' | 'mac' | 'linux' | 'other';

export function detectPlatform(ua = navigator.userAgent, touchMac = navigator.maxTouchPoints > 1): Platform {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && touchMac)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  if (/Linux/i.test(ua)) return 'linux';
  return 'other';
}

/** The installer files, built by .github/workflows/installers.yml and attached
 *  to the repository's "installers" release under these fixed names. */
const RELEASE = 'https://github.com/Servicealms/RITHI_CRM/releases/download/installers/';
export const INSTALLER_FILES = {
  windows: { file: 'RITHI-Setup.exe', url: `${RELEASE}RITHI-Setup.exe`, label: 'Windows installer (.exe)' },
  mac: { file: 'RITHI.dmg', url: `${RELEASE}RITHI.dmg`, label: 'Mac installer (.dmg)' },
  android: { file: 'RITHI.apk', url: `${RELEASE}RITHI.apk`, label: 'Android app (.apk)' },
} as const;
