// Grade de fotos agrupada pelo tamanho: até 4 colunas por dia (os de poucas fotos juntos na semana), até 7 por mês,
// depois por ano. Segurar uma foto começa a seleção; pinça muda o tamanho e a foto do meio da tela fica no lugar.
// Usado por:
//   - pages/trash/Trash.jsx
//   - shared/components/photos/PhotoBrowser.jsx

import { useEffect, useLayoutEffect, useRef } from 'react';
import { photoDragProps } from '../../hooks/useNodeDrop';
import usePinchColumns from '../../hooks/usePinchColumns';
import { dayKey, dayLabel, groupBy, mergeSmallDays, monthKey, monthLabel, yearOf } from '../../utils/dates';
import { durationText, photoUrl, photosText } from '../../utils/photos';
import { IconCheck, IconHeart, IconPlay } from '../icons';
import ScrollYearTag from './ScrollYearTag';

const HOLD_MS = 450;
const MOVE_TOLERANCE = 10; // px: mais que isso é rolagem, não "segurar"

function Tile({ photo, selecting, on, onOpen, onToggle, onHold, drag }) {
  const hold = useRef(null);
  const held = useRef(false);
  const lastTouch = useRef(0);

  const start = (e) => {
    // No celular, depois do toque o navegador imita um mousedown: ele não pode zerar o "segurou"
    if (e.touches) lastTouch.current = Date.now();
    else if (Date.now() - lastTouch.current < 1000) return;
    held.current = false;
    const p = e.touches ? e.touches[0] : e;
    hold.current = { x: p.clientX, y: p.clientY, timer: setTimeout(() => {
      held.current = true;
      navigator.vibrate?.(15);
      onHold(photo);
    }, HOLD_MS) };
  };
  const move = (e) => {
    const p = e.touches ? e.touches[0] : e;
    if (hold.current && Math.hypot(p.clientX - hold.current.x, p.clientY - hold.current.y) > MOVE_TOLERANCE) cancel();
  };
  const cancel = () => {
    clearTimeout(hold.current?.timer);
    hold.current = null;
  };
  const click = () => {
    cancel();
    if (held.current) { held.current = false; return; } // o toque que segurou já selecionou
    if (selecting) onToggle(photo);
    else onOpen(photo);
  };

  return (
    <button type="button" className={`tile ${on ? 'on' : ''}`} data-photo={photo.id} aria-pressed={selecting ? on : undefined}
      aria-label={`Foto de ${dayLabel(photo.takenAt).toLowerCase()}${photo.favorite ? ', favorita' : ''}`}
      onTouchStart={start} onTouchMove={move} onTouchEnd={cancel} onTouchCancel={cancel}
      onMouseDown={start} onMouseMove={move} onMouseUp={cancel} onMouseLeave={cancel}
      onContextMenu={(e) => e.preventDefault()} onClick={click} {...drag}>
      <img src={photoUrl(photo.id)} alt="" loading="lazy" decoding="async" />
      {photo.video && (
        <span className="video-badge"><IconPlay size={11} fill="currentColor" aria-hidden="true" />{durationText(photo.duration)}</span>
      )}
      {photo.daysLeft != null && (
        <span className={`days-left ${photo.daysLeft <= 3 ? 'soon' : ''}`} title="Dias até o OneDrive apagar de vez">
          {photo.daysLeft === 0 ? 'hoje' : `${photo.daysLeft} ${photo.daysLeft === 1 ? 'dia' : 'dias'}`}
        </span>
      )}
      {photo.favorite && photo.daysLeft == null && <IconHeart className="fav" size={16} fill="currentColor" aria-hidden="true" />}
      {selecting && <span className="check">{on && <IconCheck size={13} strokeWidth={3.5} aria-hidden="true" />}</span>}
    </button>
  );
}

/**
 * photos:    já em ordem (mais nova primeiro)
 * group:     'date' (agrupa pelas colunas) | 'none'
 * selection: { ids: Set, active, toggle(photo), start(photo) }
 * onOpen:    abre a foto (fora do modo seleção)
 */
export default function PhotoGrid({ photos, group = 'date', selection, onOpen }) {
  // Arrastar uma foto selecionada leva todas as selecionadas; uma fora da seleção vai sozinha
  const dragOf = (photo) => {
    const ids = () => (selection.ids.has(photo.id) ? [...selection.ids] : [photo.id]);
    return photoDragProps(ids, () => ids().map((id) => photoUrl(id)));
  };
  const [cols, pinchRef] = usePinchColumns();
  const mode = group === 'none' ? 'none' : cols <= 4 ? 'day' : cols <= 7 ? 'month' : 'year';

  // Foto no meio da tela: depois de trocar o tamanho, volta a ficar no meio (a página muda de altura)
  const anchor = useRef(null);
  useEffect(() => {
    const el = pinchRef.current;
    if (!el) return undefined;
    const mark = () => {
      anchor.current = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)?.closest('.tile')?.dataset.photo;
    };
    el.addEventListener('touchstart', mark, { passive: true });
    el.addEventListener('wheel', mark, { passive: true });
    return () => { el.removeEventListener('touchstart', mark); el.removeEventListener('wheel', mark); };
  }, [pinchRef]);
  useLayoutEffect(() => {
    if (anchor.current) pinchRef.current?.querySelector(`[data-photo="${anchor.current}"]`)?.scrollIntoView({ block: 'center' });
  }, [cols, pinchRef]);
  const grid = (items) => (
    <div className="photo-grid">
      {items.map((p) => (
        <Tile key={p.id} photo={p} selecting={selection.active} on={selection.ids.has(p.id)}
          onOpen={onOpen} onToggle={selection.toggle} onHold={selection.start} drag={dragOf(p)} />
      ))}
    </div>
  );
  const yearHead = (y) => (
    <h2 className="year-label"><strong>{y.label}</strong><i /><span className="mono muted">{photosText(y.items.length)}</span></h2>
  );

  if (mode === 'none') return <div ref={pinchRef} style={{ '--cols': cols }}>{grid(photos)}</div>;
  const years = groupBy(photos, yearOf, yearOf); // um ano só: sem o título do ano
  // Sempre por ano; por dia ou por mês cada ano ainda se divide (sem repetir o ano)
  return (
    <div ref={pinchRef} style={{ '--cols': cols }}>
      <ScrollYearTag rootRef={pinchRef} />
      {years.map((y, i) => (
        <section key={y.key} aria-label={y.label} data-year={y.label}>
          {/* O primeiro ano, se for o atual, não precisa de título: ficaria colado no cabeçalho */}
          {years.length > 1 && !(i === 0 && y.key === String(new Date().getFullYear())) && yearHead(y)}
          {mode === 'year' ? grid(y.items) : (mode === 'month'
            ? groupBy(y.items, monthKey, monthLabel)
            : mergeSmallDays(groupBy(y.items, dayKey, (iso) => dayLabel(iso, new Date(iso))), new Date(y.items[0].takenAt))
          ).map((d) => (
            <section key={d.key} aria-label={d.label}>
              <h2 className="day-label">{d.label}</h2>
              {grid(d.items)}
            </section>
          ))}
        </section>
      ))}
    </div>
  );
}
