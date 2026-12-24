'use client';

/* How the Messages and Tasks modules look: font, font size, room between rows and colours.
   One choice for both, as the client asked: changing it in one changes it in the other. */

import React, { useEffect, useState } from 'react';
import { ErpIc } from './ErpIc';

const VIEW_KEY = 'mx-erp-view';
const FONT_SIZES = [
  ['s', 'Small'],
  ['m', 'Normal'],
  ['l', 'Large'],
  ['xl', 'Extra large'],
] as const;
const SPACINGS = [
  ['tight', 'Compact'],
  ['m', 'Normal'],
  ['wide', 'Wide'],
  ['xwide', 'Extra wide'],
] as const;
/* Inter, Poppins and Sora are loaded with the page; the others come with the computer, each with a
   close stand-in for one that does not have it. */
const FONTS = [
  ['standard', 'Standard', "'Segoe UI', Tahoma, Arial, sans-serif"],
  ['inter', 'Inter', "'Inter', Arial, sans-serif"],
  ['poppins', 'Poppins', "'Poppins', 'Segoe UI', sans-serif"],
  ['sora', 'Sora', "'Sora', 'Segoe UI', sans-serif"],
  ['arial', 'Arial', 'Arial, Helvetica, sans-serif'],
  ['calibri', 'Calibri', "Calibri, Carlito, 'Gill Sans', sans-serif"],
  ['verdana', 'Verdana', 'Verdana, Geneva, sans-serif'],
  ['times', 'Times New Roman', "'Times New Roman', Times, serif"],
  ['georgia', 'Georgia', 'Georgia, serif'],
] as const;
const THEMES = [
  ['blue', 'Office blue'],
  ['silver', 'Silver'],
  ['green', 'Green'],
  ['maroon', 'Maroon'],
  ['teal', 'Teal'],
  ['purple', 'Purple'],
  ['orange', 'Orange'],
  ['navy', 'Navy'],
  ['rose', 'Rose'],
  ['gold', 'Gold'],
  ['graphite', 'Graphite'],
  ['custom', 'My colours'],
] as const;

export type View = { fs: string; sp: string; th: string; ff: string; base: string; hl: string };
const VIEW0: View = { fs: 'm', sp: 'm', th: 'blue', ff: 'standard', base: '#3F69AE', hl: '#FFD465' };
const isHex = (x: any) => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);

export function useLookView() {
  const [view, setView] = useState<View>(VIEW0);
  useEffect(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem(VIEW_KEY) || 'null');
      if (v && typeof v === 'object') setView({ ...VIEW0, ...v, base: isHex(v.base) ? v.base : VIEW0.base, hl: isHex(v.hl) ? v.hl : VIEW0.hl });
    } catch {
      /* a broken saved look is ignored */
    }
  }, []);
  const changeView = (patch: Partial<View>) => {
    const next = { ...view, ...patch };
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, JSON.stringify(next));
    } catch {
      /* private browsing */
    }
  };
  return { view, changeView };
}

export const lookClass = (v: View) => `erp-th-${v.th} erp-fs-${v.fs} erp-sp-${v.sp}`;
export const lookStyle = (v: View) =>
  ({
    '--e-font': (FONTS.find(([k]) => k === v.ff) || FONTS[0])[2],
    ...(v.th === 'custom' ? { '--e-base': v.base, '--e-hl': v.hl } : {}),
  }) as React.CSSProperties;

/** The bar with the Appearance window and its quick controls. `children` go at its start (e.g. Save Layout). */
export function LookBar({
  view,
  changeView,
  rowsLabel,
  children,
}: {
  view: View;
  changeView: (patch: Partial<View>) => void;
  rowsLabel: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const stepFont = (d: number) => {
    const i = FONT_SIZES.findIndex(([k]) => k === view.fs);
    changeView({ fs: FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, (i < 0 ? 1 : i) + d))][0] });
  };
  useEffect(() => {
    if (!open) return;
    const shut = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.erp-look')) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', shut);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', shut);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div className="erp-bar erp-bar2 erp-bar3" aria-label="Appearance" data-noprint="1">
      {children}
      <span className="erp-look">
        <button type="button" className={open ? 'on' : ''} onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Font, font size, room between rows and colours">
          <ErpIc name="look" /> Appearance
        </button>
        {open && (
          <div className="erp-look-pop" role="dialog" aria-label="Appearance">
            <span className="erp-look-note">Used in both Messages and Tasks.</span>
            <b>Font type</b>
            <div className="erp-look-row">
              {FONTS.map(([k, l, css]) => (
                <button key={k} type="button" aria-pressed={view.ff === k} style={{ fontFamily: css }} onClick={() => changeView({ ff: k })}>
                  {l}
                </button>
              ))}
            </div>
            <b>Font size</b>
            <div className="erp-look-row">
              {FONT_SIZES.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={view.fs === k} onClick={() => changeView({ fs: k })}>
                  {l}
                </button>
              ))}
            </div>
            <b>{rowsLabel}</b>
            <div className="erp-look-row">
              {SPACINGS.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={view.sp === k} onClick={() => changeView({ sp: k })}>
                  {l}
                </button>
              ))}
            </div>
            <b>Colours</b>
            <div className="erp-look-row">
              {THEMES.map(([k, l]) => (
                <button key={k} type="button" aria-pressed={view.th === k} onClick={() => changeView({ th: k })}>
                  <i className={`erp-sw erp-sw-${k}`} aria-hidden="true" /> {l}
                </button>
              ))}
            </div>
            <b>Pick your own colours</b>
            <div className="erp-look-row erp-look-pick">
              <label>
                <input type="color" value={view.base} onChange={(e) => changeView({ th: 'custom', base: e.target.value })} /> Main colour
              </label>
              <label>
                <input type="color" value={view.hl} onChange={(e) => changeView({ th: 'custom', hl: e.target.value })} /> Highlight
              </label>
            </div>
            <div className="erp-look-row">
              <button type="button" onClick={() => changeView(VIEW0)}>
                Back to standard
              </button>
            </div>
          </div>
        )}
      </span>
      <label className="erp-bgroup" title="Font type">
        <ErpIc name="font" /> Font
        <select className="erp-sel" value={view.ff} onChange={(e) => changeView({ ff: e.target.value })} aria-label="Font type">
          {FONTS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <span className="erp-bgroup" title="Font size">
        Font Size
        <button type="button" onClick={() => stepFont(-1)} disabled={view.fs === FONT_SIZES[0][0]} aria-label="Smaller text">
          A−
        </button>
        <button type="button" onClick={() => stepFont(1)} disabled={view.fs === FONT_SIZES[FONT_SIZES.length - 1][0]} aria-label="Larger text">
          A+
        </button>
      </span>
      <label className="erp-bgroup" title="Room between rows">
        <ErpIc name="rows" /> Spacing
        <select className="erp-sel" value={view.sp} onChange={(e) => changeView({ sp: e.target.value })} aria-label={rowsLabel}>
          {SPACINGS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <label className="erp-bgroup" title="Colours">
        <ErpIc name="colors" /> Colours
        <select className="erp-sel" value={view.th} onChange={(e) => changeView({ th: e.target.value })} aria-label="Colours">
          {THEMES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
