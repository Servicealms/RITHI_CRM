// ===========================================================================
// SNOW OVER THE SITE, FOR THE HOLIDAYS (the user, 2026-12-26: "Can u add Snow
// to the site? Till 2nd of January").
//
// One canvas over the whole page that never takes a click (pointer-events:
// none), so nothing underneath behaves differently. It switches ITSELF off:
// after SNOW_UNTIL (the reader's own date, as everywhere else in the app) it
// renders nothing, and a tab left open across that midnight stops at the next
// check. Nobody has to remember to take it down.
//
// Kept light on purpose: a few dozen flakes, paused while the tab is hidden,
// and no snow at all for a reader whose device asks for reduced motion. The
// flakes are white with a soft blue edge, so they read on the light theme as
// well as the dark one.
//
// AND ANYBODY CAN TURN IT OFF (the user, same day: "Add a toggle to turn snow
// off"): account menu → Turn snow off. The choice is kept on THIS device (localStorage),
// like a theme, and every open RITHI tab follows it at once.
// ===========================================================================
import { useEffect, useRef, useState } from 'react';
import { todayLocal } from '../lib/dates';

/** The last day it snows, inclusive. */
export const SNOW_UNTIL = '2027-01-02';

const OFF_KEY = 'rithi.snow.off';
const EVENT = 'rithi-snow';

/** Is it the snow season at all? The menu offers the switch only then. */
export const snowSeason = () => todayLocal() <= SNOW_UNTIL;

/** Has this device turned the snow off? */
export const snowTurnedOff = () => {
  try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; }
};

/** Turn the snow on or off on this device; every open tab follows. */
export function setSnowOff(off: boolean) {
  try {
    if (off) localStorage.setItem(OFF_KEY, '1'); else localStorage.removeItem(OFF_KEY);
  } catch { /* storage refused: the change still applies to this tab */ }
  window.dispatchEvent(new Event(EVENT));
}

/** The switch's state, kept in step with the other tabs. */
export function useSnowOff(): boolean {
  const [off, setOff] = useState(snowTurnedOff);
  useEffect(() => {
    const sync = () => setOff(snowTurnedOff());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  return off;
}

const snowing = () =>
  snowSeason() &&
  !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

type Flake = { x: number; y: number; r: number; vy: number; vx: number; phase: number };

export function Snow() {
  const [season, setOn] = useState(snowing);
  const off = useSnowOff();
  const on = season && !off;
  const ref = useRef<HTMLCanvasElement>(null);

  // Re-ask every ten minutes, so the snow stops on the night it should.
  useEffect(() => {
    const t = window.setInterval(() => setOn(snowing()), 10 * 60 * 1000);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!on) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let w = 0, h = 0, flakes: Flake[] = [], raf = 0, last = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const make = (anywhere: boolean): Flake => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -10,
      r: 1.2 + Math.random() * 2.6,
      vy: 18 + Math.random() * 32,          // pixels a second
      vx: -6 + Math.random() * 12,
      phase: Math.random() * Math.PI * 2,
    });
    const resize = () => {
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = Math.round(Math.min(90, Math.max(30, (w * h) / 22000)));
      while (flakes.length < want) flakes.push(make(true));
      flakes.length = want;
    };
    const frame = (t: number) => {
      const dt = last ? Math.min((t - last) / 1000, 0.05) : 0;
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.phase += dt;
        f.y += f.vy * dt;
        f.x += (f.vx + Math.sin(f.phase) * 10) * dt;
        if (f.y > h + 10) Object.assign(f, make(false));
        if (f.x < -10) f.x = w + 10; else if (f.x > w + 10) f.x = -10;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.shadowColor = 'rgba(110,150,200,0.85)';
        ctx.shadowBlur = 3;
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    resize();
    raf = requestAnimationFrame(frame);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [on]);

  if (!on) return null;
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 9000 }}
    />
  );
}
