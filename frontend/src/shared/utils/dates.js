// Datas das fotos em português: rótulo do dia na grade, ano, data longa e agrupamentos.
// Usado por:
//   - pages/photos/Photos.jsx
//   - pages/viewer/Viewer.jsx
//   - pages/viewer/components/InfoSheet.jsx
//   - shared/components/photos/PhotoGrid.jsx

// A hora vem do relógio da câmera, sem fuso ("2026-12-06T10:30:00"): new Date lê como hora local, sem mudar o dia.
const parse = (iso) => new Date(iso);

const WEEKDAY = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];
const MONTH = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
const MONTH_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro',
  'outubro', 'novembro', 'dezembro'];

export const dayKey = (iso) => iso.slice(0, 10);
export const yearOf = (iso) => iso.slice(0, 4);

/** "SÁB 20 DEZ", com o ano quando não é o ano atual ("SÁB 20 DEZ 2025"). */
export function dayLabel(iso, now = new Date()) {
  const d = parse(iso);
  const base = `${WEEKDAY[d.getDay()]} ${d.getDate()} ${MONTH[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** "6 de dezembro de 2026" */
export function longDate(iso) {
  const d = parse(iso);
  return `${d.getDate()} de ${MONTH_LONG[d.getMonth()]} de ${d.getFullYear()}`;
}

/** "10:30" */
export function timeOf(iso) {
  const d = parse(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Junta as fotos (já em ordem) em grupos seguidos com a mesma chave: [{ key, label, items }]. */
export function groupBy(photos, keyOf, labelOf) {
  const groups = [];
  for (const p of photos) {
    const key = keyOf(p.takenAt);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(p);
    else groups.push({ key, label: labelOf(p.takenAt), items: [p] });
  }
  return groups;
}
