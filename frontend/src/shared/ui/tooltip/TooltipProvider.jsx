// Troca a dica nativa do navegador (atributo title) por uma bolha no estilo do app.
// Usado por: app/Providers.jsx

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const SHOW_DELAY_MS = 300;
const GAP = 8;

/**
 * Works for any element with `title` (or `data-tooltip`), on mouse hover and keyboard focus, so
 * writing `<button title="Apagar">` is enough. Mounted once, in app/Providers.
 * A click or tap hides the tip (on the phone a tap fakes a hover, so touch never opens it).
 */
export default function TooltipProvider() {
  const [tip, setTip] = useState(null); // { text, rect }
  const timer = useRef(null);
  const current = useRef(null);
  const lastPointer = useRef('mouse');

  useEffect(() => {
    function hide() {
      clearTimeout(timer.current);
      current.current = null;
      setTip(null);
    }
    function trackPointer(e) {
      lastPointer.current = e.pointerType || 'mouse';
    }
    function show(e) {
      if (e.type === 'mouseover' && lastPointer.current !== 'mouse') return;
      const el = e.target instanceof Element ? e.target.closest('[title], [data-tooltip]') : null;
      if (!el || el === current.current) return;
      if (e.type === 'focusin' && !el.matches(':focus-visible')) return;
      // Keep the text and drop `title`, so the browser does not show its own tip too.
      if (el.hasAttribute('title')) {
        const title = el.getAttribute('title');
        el.removeAttribute('title');
        if (title) el.dataset.tooltip = title;
      }
      const text = el.dataset.tooltip;
      if (!text) return;
      hide();
      current.current = el;
      timer.current = setTimeout(() => setTip({ text, rect: el.getBoundingClientRect(), bounds: el.closest('[data-tooltip-bounds]')?.getBoundingClientRect() }), SHOW_DELAY_MS);
    }
    function leave(e) {
      if (current.current && !(e.relatedTarget instanceof Node && current.current.contains(e.relatedTarget))) hide();
    }

    const doc = [['mouseover', show], ['focusin', show], ['mouseout', leave], ['focusout', hide]];
    const captured = [['pointerdown', trackPointer], ['pointerover', trackPointer], ['mousedown', hide], ['click', hide], ['keydown', hide]];
    doc.forEach(([type, fn]) => document.addEventListener(type, fn));
    captured.forEach(([type, fn]) => document.addEventListener(type, fn, true));
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      doc.forEach(([type, fn]) => document.removeEventListener(type, fn));
      captured.forEach(([type, fn]) => document.removeEventListener(type, fn, true));
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  if (!tip) return null;
  const { rect, text, bounds } = tip;
  const above = rect.top > 48;
  // Dentro de um painel marcado com data-tooltip-bounds, a bolha não passa da borda dele
  const minX = (bounds?.left ?? 0) + 12;
  const maxX = (bounds?.right ?? window.innerWidth) - 12;
  const half = Math.min(130, (maxX - minX) / 2);
  const style = {
    left: Math.min(Math.max(rect.left + rect.width / 2, minX + half), maxX - half),
    maxWidth: half * 2,
    ...(above ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
  };
  return createPortal(<div className="tooltip-bubble" role="tooltip" style={style}>{text}</div>, document.body);
}
