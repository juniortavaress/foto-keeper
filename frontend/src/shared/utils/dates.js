// Datas das fotos em português: rótulo do dia na grade, ano, data longa e agrupamentos
// (dias com poucas fotos se juntam aos vizinhos da mesma semana).
// Usado por:
//   - pages/duplicates/Duplicates.jsx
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

export const monthKey = (iso) => iso.slice(0, 7);

/** "DEZEMBRO" */
export const monthLabel = (iso) => MONTH_LONG[parse(iso).getMonth()].toUpperCase();

// Segunda-feira da semana da foto (as semanas vão de segunda a domingo)
function weekKey(iso) {
  const d = parse(iso.slice(0, 10) + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** "18–20 DEZ" (do dia mais antigo ao mais novo); de um mês a outro: "29 NOV–2 DEZ". Ano quando não é o atual. */
export function dayRangeLabel(newest, oldest, now = new Date()) {
  const a = parse(oldest);
  const b = parse(newest);
  if (dayKey(newest) === dayKey(oldest)) return dayLabel(newest, now);
  const base = a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTH[b.getMonth()]}`
    : `${a.getDate()} ${MONTH[a.getMonth()]}–${b.getDate()} ${MONTH[b.getMonth()]}`;
  return b.getFullYear() === now.getFullYear() ? base : `${base} ${b.getFullYear()}`;
}

const FEW = 3; // dia com até 3 fotos se junta com os vizinhos da mesma semana

/** Dias com poucas fotos se juntam aos vizinhos da mesma semana (grupos de groupBy por dia, mais novo primeiro). */
export function mergeSmallDays(days, now = new Date()) {
  const out = [];
  for (const d of days) {
    const last = out[out.length - 1];
    const first = d.items[0].takenAt;
    if (last && weekKey(last.items[0].takenAt) === weekKey(first) && (d.items.length <= FEW || last.items.length <= FEW)) {
      last.items.push(...d.items);
      last.key += `+${d.key}`;
      last.label = dayRangeLabel(last.items[0].takenAt, d.items[d.items.length - 1].takenAt, now);
    } else out.push({ ...d, items: [...d.items] });
  }
  return out;
}
