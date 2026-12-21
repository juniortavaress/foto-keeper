// Segurar um cartão (toque ou mouse) começa a seleção; mexer o dedo é rolagem e cancela.
// Usado por: pages/albums/components/NodeCard.jsx

import { useRef } from 'react';

const HOLD_MS = 450;
const MOVE_TOLERANCE = 10; // px

/** Devolve { handlers, wasHeld() }: espalhe handlers no elemento; wasHeld() diz se o último toque foi "segurar". */
export default function useHold(onHold) {
  const hold = useRef(null);
  const held = useRef(false);
  const cancel = () => {
    clearTimeout(hold.current?.timer);
    hold.current = null;
  };
  const start = (e) => {
    held.current = false;
    const p = e.touches ? e.touches[0] : e;
    hold.current = { x: p.clientX, y: p.clientY, timer: setTimeout(() => {
      held.current = true;
      navigator.vibrate?.(15);
      onHold();
    }, HOLD_MS) };
  };
  const move = (e) => {
    const p = e.touches ? e.touches[0] : e;
    if (hold.current && Math.hypot(p.clientX - hold.current.x, p.clientY - hold.current.y) > MOVE_TOLERANCE) cancel();
  };
  const handlers = {
    onTouchStart: start, onTouchMove: move, onTouchEnd: cancel, onTouchCancel: cancel,
    onMouseDown: start, onMouseMove: move, onMouseUp: cancel, onMouseLeave: cancel,
  };
  const wasHeld = () => {
    const was = held.current;
    held.current = false;
    return was;
  };
  return { handlers, wasHeld };
}
