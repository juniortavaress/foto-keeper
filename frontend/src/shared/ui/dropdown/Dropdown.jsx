// Lista suspensa do app no lugar do <select> nativo: mesmas props e filhos (<option>, <optgroup>).
// Usado por: pages/account/Account.jsx

import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react';
import { IconCheck, IconChevronDown } from '../../components/icons';

// Lê os <option> (e os de dentro de <optgroup>) como uma lista simples
function readOptions(children) {
  const out = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === 'optgroup') out.push(...readOptions(child.props.children));
    else if (child.type === 'option') {
      out.push({ value: String(child.props.value ?? child.props.children), label: child.props.children, disabled: child.props.disabled });
    }
  });
  return out;
}

/** value, onChange (recebe { target: { value } }), id, disabled, className, aria-label e os <option> como filhos. */
export default function Dropdown({ value, onChange, children, id, disabled, className = '', ...rest }) {
  const options = readOptions(children);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef(null);
  const listId = useId();
  const current = options.find((o) => o.value === String(value)) || options[0];

  // Fecha ao tocar fora
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  function choose(o) {
    setOpen(false);
    if (!o.disabled && o.value !== current?.value) onChange?.({ target: { value: o.value } });
  }

  function openList() {
    setActive(Math.max(0, options.indexOf(current)));
    setOpen(true);
  }

  function onKey(e) {
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); return; }
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(options.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(options[active]); }
    else if (e.key === 'Tab') setOpen(false);
  }

  return (
    <div className={`dropdown ${className}`} ref={box}>
      <button type="button" id={id} className="dropdown-trigger" disabled={disabled} aria-haspopup="listbox"
        aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => (open ? setOpen(false) : openList())} onKeyDown={onKey} {...rest}>
        <span>{current?.label}</span>
        <IconChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <ul className="dropdown-list" id={listId} role="listbox">
          {options.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === current?.value} aria-disabled={o.disabled || undefined}
              className={i === active ? 'active' : ''} onPointerEnter={() => setActive(i)} onClick={() => choose(o)}>
              <span>{o.label}</span>
              {o.value === current?.value && <IconCheck size={16} strokeWidth={2.5} aria-hidden="true" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
