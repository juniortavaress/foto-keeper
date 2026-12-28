// Zoom da foto aberta (pinça no celular; rodinha e arrastar no computador) e os toques nela:
// um toque chama onTap (espera um pouco para ver se vem o segundo), dois chamam onDoubleTap.
// Usado por: pages/viewer/Viewer.jsx

import { useEffect, useRef, useState } from 'react';

const MAX = 5;
const DOUBLE_MS = 280; // tempo entre os dois toques
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export default function useZoom(resetKey, { onTap, onDoubleTap } = {}) {
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const stage = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const moved = useRef(false); // arrastou: o clique que vem depois não mexe nos menus
  const lastTap = useRef(0);
  const tapTimer = useRef(null);
  const down = useRef({ x: 0, y: 0 }); // onde o dedo encostou
  const slid = useRef(false); // o dedo andou: não é toque (mas pode ser deslizar para trocar de foto)
  const handlers = useRef({ onTap, onDoubleTap });
  useEffect(() => { handlers.current = { onTap, onDoubleTap }; });
  useEffect(() => () => clearTimeout(tapTimer.current), []);
  const z = useRef(zoom);
  z.current = zoom;

  useEffect(() => { setZoom({ s: 1, x: 0, y: 0 }); }, [resetKey]);

  // Ponto da tela relativo ao centro da foto
  const local = (cx, cy) => {
    const r = stage.current.getBoundingClientRect();
    return { px: cx - r.left - r.width / 2, py: cy - r.top - r.height / 2 };
  };
  // Muda a escala mantendo parado o ponto debaixo do dedo/cursor
  const zoomAt = (cur, s2, cx, cy) => {
    const s = clamp(s2, 1, MAX);
    if (s === 1) return { s: 1, x: 0, y: 0 };
    const { px, py } = local(cx, cy);
    return { s, x: px - (px - cur.x) * (s / cur.s), y: py - (py - cur.y) * (s / cur.s) };
  };

  // Rodinha precisa de listener não passivo para impedir a rolagem da página
  useEffect(() => {
    const el = stage.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      setZoom((cur) => zoomAt(cur, cur.s * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  const pair = () => {
    const [a, b] = [...pointers.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  };

  const onPointerDown = (e) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) { moved.current = false; slid.current = false; down.current = { x: e.clientX, y: e.clientY }; }
    if (pointers.current.size === 2) gesture.current = { kind: 'pinch', ...pair(), start: z.current };
    else if (z.current.s > 1) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, start: z.current };
    }
  };
  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // Deslizar para trocar de foto ou fechar também não é toque
    if (Math.abs(e.clientX - down.current.x) + Math.abs(e.clientY - down.current.y) > 10) slid.current = true;
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch' && pointers.current.size >= 2) {
      const p = pair();
      const next = zoomAt(g.start, g.start.s * (p.d / g.d), g.cx, g.cy);
      moved.current = true;
      setZoom(next.s === 1 ? next : { ...next, x: next.x + p.cx - g.cx, y: next.y + p.cy - g.cy });
    } else if (g.kind === 'pan') {
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
      setZoom({ ...g.start, x: g.start.x + dx, y: g.start.y + dy });
    }
  };
  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else if (pointers.current.size === 1 && z.current.s > 1) {
      const [p] = [...pointers.current.values()];
      gesture.current = { kind: 'pan', sx: p.x, sy: p.y, start: z.current };
    }
    // Toque (dedo ou mouse) que não arrastou: um ou dois, mesmo com zoom
    if (e.type === 'pointerup' && !moved.current && !slid.current && pointers.current.size === 0) {
      const now = Date.now();
      clearTimeout(tapTimer.current);
      if (now - lastTap.current < DOUBLE_MS) {
        lastTap.current = 0;
        handlers.current.onDoubleTap?.(e.clientX, e.clientY);
      } else {
        lastTap.current = now;
        tapTimer.current = setTimeout(() => handlers.current.onTap?.(), DOUBLE_MS);
      }
    }
  };

  return {
    zoomed: zoom.s > 1,
    busy: () => z.current.s > 1 || pointers.current.size > 1 || moved.current, // não troca de foto nem fecha
    style: { transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})` },
    stageProps: {
      ref: stage, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp,
    },
  };
}
