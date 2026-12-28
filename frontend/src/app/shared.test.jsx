// Testes do que está em shared/: datas em português e a árvore de destino.

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, renderApp, tree } from '../../test/helpers';
import TreePicker from '../shared/components/library/TreePicker';
import { dayKey, dayLabel, groupBy, longDate, mergeSmallDays, timeOf, yearOf } from '../shared/utils/dates';
import { photosText } from '../shared/utils/photos';

describe('dates', () => {
  const now = new Date(2026, 11, 21);

  it('day label in Portuguese, with the year only when it is not this year', () => {
    expect(dayLabel('2026-12-20T10:30:00', now)).toBe('DOM 20 DEZ');
    expect(dayLabel('2025-03-01T08:00:00', now)).toBe('SÁB 1 MAR 2025');
  });

  it('long date and time keep the camera clock (no timezone shift)', () => {
    expect(longDate('2026-12-06T23:30:00')).toBe('6 de dezembro de 2026');
    expect(timeOf('2026-12-06T23:30:00')).toBe('23:30');
  });

  it('groups consecutive photos by key', () => {
    const photos = [{ takenAt: '2026-01-01T00:00:00' }, { takenAt: '2026-05-01T00:00:00' }, { takenAt: '2025-01-01T00:00:00' }];
    expect(groupBy(photos, yearOf, yearOf).map((g) => [g.key, g.items.length])).toEqual([['2026', 2], ['2025', 1]]);
  });

  it('days with few photos join their neighbours in the same week', () => {
    const at = (iso) => ({ takenAt: iso });
    const many = (day) => [1, 2, 3, 4].map((h) => at(`${day}T0${h}:00:00`));
    // 18 e 20 de dez (sex e dom) são da mesma semana; 13 (dom) é da anterior e entra no dia 10, que tem 4 fotos
    const photos = [at('2026-12-20T10:00:00'), at('2026-12-18T10:00:00'), at('2026-12-13T10:00:00'),
      ...many('2026-12-10'), at('2026-11-30T10:00:00')];
    const days = mergeSmallDays(groupBy(photos, dayKey, (iso) => dayLabel(iso, now)), now);
    expect(days.map((d) => [d.label, d.items.length])).toEqual([
      ['18–20 DEZ', 2], ['10–13 DEZ', 5], ['SEG 30 NOV', 1]]);
  });

  it('plural', () => {
    expect(photosText(1)).toBe('1 item');
    expect(photosText(3)).toBe('3 itens');
  });
});

describe('TreePicker', () => {
  it('shows the tree indented and blocks what cannot be chosen', async () => {
    mockApi({ 'GET nodes/tree': tree });
    const onChange = vi.fn();
    renderApp(<TreePicker value={undefined} onChange={onChange}
      allow={(n) => (n.kind === 'album' ? true : 'NÃO')} />);
    expect(await screen.findByRole('option', { name: /2026/ })).toBeDisabled();
    expect(screen.queryByRole('option', { name: /Peri/ })).not.toBeInTheDocument(); // começa fechada
    await userEvent.click(screen.getByRole('button', { name: 'Abrir 2026' }));
    const peri = screen.getByRole('option', { name: /Peri/ });
    await userEvent.click(peri);
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('can offer the root and hide items', async () => {
    mockApi({ 'GET nodes/tree': tree });
    renderApp(<TreePicker value={null} onChange={() => {}} root="Álbuns (início)" hide={(n) => n.kind !== 'collection'} />);
    expect(await screen.findByRole('option', { name: /Álbuns \(início\)/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('option', { name: /Peri/ })).not.toBeInTheDocument();
  });
});
