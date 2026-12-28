// Tamanho da grade pelo gesto de pinça (abrir os dedos = fotos maiores), como na galeria do celular.
// Usado por: shared/components/photos/PhotoGrid.jsx

import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'gridColumns';
const MIN = 2;
const MAX = 10;
const STEP = 60; // px de pinça para trocar uma coluna

const clamp = (n) => Math.min(MAX, Math.max(MIN, n));
const saved = () => clamp(Number(localStorage.getItem(KEY)) || 4);
const distance = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

/** Devolve [colunas, ref]: ponha o ref na grade. No computador, Ctrl + roda do mouse faz o mesmo. */
export default function usePinchColumns() {
  const [cols, setCols] = useState(saved);
  const ref = useRef(null);
  const pinch = useRef(null);

  const change = useCallback((delta) => {
    setCols((c) => {
      const next = clamp(c + delta);
      localStorage.setItem(KEY, String(next));
      return next;
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onStart = (e) => {
      if (e.touches.length === 2) pinch.current = distance(e.touches);
    };
    const onMove = (e) => {
      if (e.touches.length !== 2 || pinch.current == null) return;
      e.preventDefault();
      const d = distance(e.touches);
      if (Math.abs(d - pinch.current) >= STEP) {
        change(d > pinch.current ? -1 : 1);
        pinch.current = d;
      }
    };
    const onEnd = () => { pinch.current = null; };
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      change(e.deltaY < 0 ? -1 : 1);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [change]);

  return [cols, ref];
}
