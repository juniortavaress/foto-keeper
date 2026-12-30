// Testes das telas: entrar e criar conta, Fotos, Álbuns, Pastas, Favoritas, Menu, Lixeira e a foto em tela cheia.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { folderTree, mockApi, node, photo, renderApp, tree } from '../../test/helpers';
import Account from '../pages/account/Account';
import Albums from '../pages/albums/Albums';
import Duplicates from '../pages/duplicates/Duplicates';
import Favorites from '../pages/favorites/Favorites';
import Folders from '../pages/folders/Folders';
import Menu from '../pages/menu/Menu';
import OneDrive from '../pages/onedrive/OneDrive';
import Photos from '../pages/photos/Photos';
import Trash from '../pages/trash/Trash';
import Viewer from '../pages/viewer/Viewer';

/** Segura a foto (toque longo) para entrar no modo seleção. */
async function hold(el) {
  vi.useFakeTimers();
  fireEvent.mouseDown(el, { clientX: 5, clientY: 5 });
  act(() => { vi.advanceTimersByTime(500); });
  fireEvent.mouseUp(el);
  fireEvent.click(el);
  vi.useRealTimers();
}

describe('login', () => {
  const user = { id: 1, name: 'Dono', email: 'dono@exemplo.com' };

  it('shows only the login screen until logged in', async () => {
    const calls = mockApi({ 'POST login': { loggedIn: true, user }, 'GET photos': [] }, { loggedIn: false });
    renderApp(<Photos />);
    const email = await screen.findByLabelText('E-mail');
    expect(screen.queryByText('Fotos', { selector: 'h1' })).not.toBeInTheDocument();
    await userEvent.type(email, 'dono@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo-123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('Nenhuma foto ainda')).toBeInTheDocument();
    expect(calls.find((c) => c.path === 'login').body).toEqual({ email: 'dono@exemplo.com', password: 'segredo-123' });
    expect(calls.find((c) => c.path === 'login').csrf).toBe('photo-keeper');  // proteção contra CSRF
  });

  it('shows the server message on a wrong password', async () => {
    mockApi({ 'POST login': () => new Response(JSON.stringify({ error: 'E-mail ou senha incorretos.' }), { status: 401 }) },
      { loggedIn: false });
    renderApp(<Photos />);
    await userEvent.type(await screen.findByLabelText('E-mail'), 'a@b.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
  });

  it('creates an account and enters', async () => {
    const calls = mockApi({ 'POST register': { loggedIn: true, user }, 'GET photos': [] }, { loggedIn: false });
    renderApp(<Photos />);
    await userEvent.click(await screen.findByRole('link', { name: 'Criar conta' }));
    await userEvent.type(await screen.findByLabelText('Nome'), 'Dono');
    await userEvent.type(screen.getByLabelText('E-mail'), 'dono@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'curta');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('pelo menos 8');
    await userEvent.type(screen.getByLabelText('Senha'), '-mais-longa');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Nenhuma foto ainda')).toBeInTheDocument();
    expect(calls.find((c) => c.path === 'register').body).toEqual({ name: 'Dono', email: 'dono@exemplo.com', password: 'curta-mais-longa' });
  });
});

describe('Photos', () => {
  it('groups photos by day, newest first', async () => {
    mockApi({ 'GET photos': [photo({ takenAt: '2026-12-20T10:00:00' }), photo({ takenAt: '2026-11-29T09:00:00' })] });
    renderApp(<Photos />);
    expect(await screen.findByRole('heading', { name: 'DOM 20 DEZ' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'DOM 29 NOV' })).toBeInTheDocument();
  });

  it('holding with the finger keeps the photo selected after the fake mouse events', async () => {
    mockApi({ 'GET photos': [photo({ id: 7 }), photo({ id: 8 })] });
    renderApp(<Photos />);
    const [tile] = await screen.findAllByRole('button', { name: /Foto de/ });
    vi.useFakeTimers();
    fireEvent.touchStart(tile, { touches: [{ clientX: 5, clientY: 5 }] });
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.touchEnd(tile);
    // o celular imita o mouse depois do toque
    fireEvent.mouseDown(tile, { clientX: 5, clientY: 5 });
    fireEvent.mouseUp(tile);
    fireEvent.click(tile);
    vi.useRealTimers();
    expect(screen.getByRole('heading', { name: '1 selecionada' })).toBeInTheDocument();
  });

  it('a tap opens the photo; holding starts the selection with the actions', async () => {
    const calls = mockApi({ 'GET photos': [photo({ id: 7 }), photo({ id: 8 })], 'POST photos/favorite': { changed: 2 } });
    renderApp(<Photos />);
    const tiles = await screen.findAllByRole('button', { name: /Foto de/ });
    await hold(tiles[0]);
    expect(screen.getByRole('heading', { name: '1 selecionada' })).toBeInTheDocument();
    fireEvent.click(tiles[1]); // na seleção, um toque marca outra
    expect(screen.getByRole('heading', { name: '2 selecionadas' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Favoritar' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/favorite').body).toEqual({ ids: [7, 8], value: true }));
    expect(await screen.findByText('2 itens nas favoritas')).toBeInTheDocument();
  });

  it('opens the photo on a tap', async () => {
    mockApi({ 'GET photos': [photo({ id: 7 })] });
    renderApp(<Photos />);
    await userEvent.click(await screen.findByRole('button', { name: /Foto de/ }));
    expect(screen.getByText('tela da foto')).toBeInTheDocument();
  });

  it('moving picks a OneDrive folder and keeps the albums', async () => {
    const calls = mockApi({ 'GET photos': [photo({ id: 7 })], 'GET folders/tree': folderTree, 'POST photos/move': { changed: 1 } });
    renderApp(<Photos />);
    await hold(await screen.findByRole('button', { name: /Foto de/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Mover de pasta' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Os álbuns em que a foto está continuam iguais/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: /^Abrir/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /Galeria/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mover para Galeria' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/move').body).toEqual({ ids: [7], folderId: 21 }));
  });

  it('adding to an album keeps the file where it is', async () => {
    const calls = mockApi({ 'GET photos': [photo({ id: 7 })], 'GET nodes/tree': tree, 'POST photos/add': { changed: 1 } });
    renderApp(<Photos />);
    await hold(await screen.findByRole('button', { name: /Foto de/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar a álbum' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/O arquivo continua na pasta dele/)).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: /2026/ })).toBeDisabled(); // coleção
    await userEvent.click(within(dialog).getByRole('option', { name: /Comidas/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Adicionar a Comidas' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/add').body).toEqual({ ids: [7], nodeId: 4 }));
  });

  it('deleting asks first and sends to the trash', async () => {
    const calls = mockApi({ 'GET photos': [photo({ id: 7 })], 'POST photos/trash': { changed: 1 } });
    renderApp(<Photos />);
    await hold(await screen.findByRole('button', { name: /Foto de/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Apagar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar para a lixeira' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/trash').body).toEqual({ ids: [7] }));
  });

  it('uploads photos from the phone one by one, skipping repeats', async () => {
    const calls = mockApi({
      'GET photos': [],
      'GET folders/tree': folderTree,
      'POST photos/upload': (() => { let n = 0; return () => ({ skipped: n++ === 1, photo: photo() }); })(),
    });
    renderApp(<Photos />);
    await screen.findByText('Nenhuma foto ainda');
    const files = [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['b'], 'b.jpg', { type: 'image/jpeg' })];
    fireEvent.change(screen.getByTestId('pick-photos'), { target: { files } });
    const dialog = await screen.findByRole('dialog', { name: 'Enviar 2 itens' });
    await userEvent.click(within(dialog).getByRole('button', { name: /^Abrir/ }));
    await userEvent.click(within(dialog).getByRole('option', { name: /Galeria/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enviar' }));
    expect(await within(dialog).findByRole('button', { name: 'Pronto' })).toBeInTheDocument();
    expect(within(dialog).getByText(/1 já estava na pasta e foi pulada/)).toBeInTheDocument();
    const sent = calls.filter((c) => c.path === 'photos/upload');
    expect(sent).toHaveLength(2);
    expect(sent[0].body.get('folderId')).toBe('21');
  });

  it('uploads a whole folder keeping its subfolders, into a folder created in the modal', async () => {
    const calls = mockApi({
      'GET photos': [],
      'GET folders/tree': folderTree,
      'POST folders': { id: 30, name: 'Novas' },
      'POST photos/upload': () => ({ skipped: false, photo: photo() }),
    });
    renderApp(<Photos />);
    await screen.findByText('Nenhuma foto ainda');
    const file = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
    Object.defineProperty(file, 'webkitRelativePath', { value: 'Viagem/Dia 1/a.jpg' });
    const notPhoto = new File(['x'], 'notas.txt');
    Object.defineProperty(notPhoto, 'webkitRelativePath', { value: 'Viagem/notas.txt' });
    fireEvent.change(screen.getByTestId('pick-folder'), { target: { files: [file, notPhoto] } });
    const dialog = await screen.findByRole('dialog', { name: 'Enviar a pasta "Viagem"' });
    await userEvent.click(within(dialog).getByRole('button', { name: /Nova pasta/ }));
    await userEvent.type(within(dialog).getByLabelText('Nome da nova pasta'), 'Novas{Enter}');
    await waitFor(() => expect(calls.find((c) => c.path === 'folders' && c.method === 'POST').body).toEqual({ name: 'Novas', parentId: null }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Enviar' }));
    expect(await within(dialog).findByRole('button', { name: 'Pronto' })).toBeInTheDocument();
    const sent = calls.filter((c) => c.path === 'photos/upload');
    expect(sent).toHaveLength(1);
    expect(sent[0].body.get('folderId')).toBe('30');
    expect(sent[0].body.get('subPath')).toBe('Viagem/Dia 1');
  });
});

describe('Albums', () => {
  const root = {
    node: null, path: [], loose: { photos: 5, covers: [13] },
    children: [
      node({ id: 1, name: '2026', collections: 1, albums: 3, covers: [10, 11] }),
      node({ id: 4, name: 'Comidas', kind: 'album', photos: 233, covers: [12] }),
    ],
  };

  it('shows collections and albums as cards', async () => {
    mockApi({ 'GET nodes': root });
    renderApp(<Albums />);
    expect(await screen.findByRole('link', { name: /Comidas/ })).toBeInTheDocument();
    expect(screen.queryByText('1 coleção · 3 álbuns')).not.toBeInTheDocument(); // coleções na outra aba
    await userEvent.click(screen.getByRole('tab', { name: /Coleções/ }));
    expect(screen.getByText('1 coleção · 3 álbuns')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Álbuns/ }));
    expect(screen.getByRole('link', { name: /Comidas/ })).toHaveAttribute('href', '/albuns/4');
    expect(screen.getByRole('link', { name: /Sem álbum/ })).toHaveAttribute('href', '/albuns/sem-album');
  });

  it('moves an album into a collection by drag and drop', async () => {
    const calls = mockApi({ 'GET nodes': root, 'PATCH nodes/4': { id: 4 } });
    renderApp(<Albums />);
    const album = (await screen.findByText('Comidas')).closest('a');
    const data = {};
    const dataTransfer = { types: ['application/x-node-ids'], setData: (k, v) => { data[k] = v; }, getData: (k) => data[k] };
    fireEvent.dragStart(album, { dataTransfer });
    fireEvent.dragOver(screen.getByRole('tab', { name: /Coleções/ }), { dataTransfer }); // a aba abre sozinha
    const collection = (await screen.findByText('2026')).closest('a');
    fireEvent.dragOver(collection, { dataTransfer });
    fireEvent.drop(collection, { dataTransfer });
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ parentId: 1 }));
    expect(await screen.findByText('"Comidas" agora está em "2026"')).toBeInTheDocument();
  });

  it('moves an album out of a collection by dropping it on the trail', async () => {
    const inside = { node: node({ id: 1, name: '2026' }), path: [{ id: 1, name: '2026' }], children: [node({ id: 5, name: 'Praia', kind: 'album', photos: 3 })] };
    const calls = mockApi({ 'GET nodes/1': inside, 'PATCH nodes/5': { id: 5 } });
    renderApp(<Albums />, { path: '/albuns/1', route: '/albuns/:id' });
    const album = (await screen.findByText('Praia')).closest('a');
    const trail = screen.getByRole('link', { name: 'Álbuns' });
    const data = {};
    const dataTransfer = { types: ['application/x-node-ids'], setData: (k, v) => { data[k] = v; }, getData: (k) => data[k] };
    fireEvent.dragStart(album, { dataTransfer });
    fireEvent.dragOver(trail, { dataTransfer });
    fireEvent.drop(trail, { dataTransfer });
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ parentId: null }));
  });

  it('selects albums by holding and moves or deletes them', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = mockApi({ 'GET nodes': root, 'GET nodes/tree': tree, 'DELETE nodes/4': null });
    renderApp(<Albums />);
    const album = (await screen.findByText('Comidas')).closest('a');
    fireEvent.mouseDown(album, { clientX: 5, clientY: 5 });
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.mouseUp(album);
    fireEvent.click(album); // o clique de soltar não pode desmarcar
    vi.useRealTimers();
    expect(await screen.findByText('1 selecionado')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Apagar' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apagar' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === 'nodes/4')).toBe(true));
    expect(await screen.findByText('1 item apagado')).toBeInTheDocument();
  });

  it('moves selected albums into a collection created in the move modal, and Esc leaves the selection', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = mockApi({ 'GET nodes': root, 'GET nodes/tree': tree, 'POST nodes': { id: 30, name: 'Viagens', kind: 'collection' }, 'PATCH nodes/4': { id: 4 } });
    renderApp(<Albums />);
    const album = (await screen.findByText('Comidas')).closest('a');
    fireEvent.mouseDown(album, { clientX: 5, clientY: 5 });
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.mouseUp(album);
    vi.useRealTimers();
    await userEvent.click(await screen.findByRole('button', { name: 'Mover' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mover "Comidas"' });
    await userEvent.click(within(dialog).getByRole('button', { name: /Nova coleção/ }));
    await userEvent.type(within(dialog).getByLabelText('Nome da nova coleção'), 'Viagens{Enter}');
    await waitFor(() => expect(calls.find((c) => c.method === 'POST').body).toEqual({ name: 'Viagens', kind: 'collection', parentId: null }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mover' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ parentId: 30 }));
    fireEvent.mouseDown(screen.getByText('Comidas').closest('a'), { clientX: 5, clientY: 5 });
    expect(screen.queryByText('1 selecionado')).not.toBeInTheDocument();
  });

  it('leaves the selection with Esc', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockApi({ 'GET nodes': root });
    renderApp(<Albums />);
    const album = (await screen.findByText('Comidas')).closest('a');
    fireEvent.mouseDown(album, { clientX: 5, clientY: 5 });
    act(() => { vi.advanceTimersByTime(500); });
    fireEvent.mouseUp(album);
    vi.useRealTimers();
    expect(await screen.findByText('1 selecionado')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByText('1 selecionado')).not.toBeInTheDocument());
  });

  it('creates a collection from the menu', async () => {
    const calls = mockApi({ 'GET nodes': root, 'GET nodes/tree': tree, 'POST nodes': { id: 9, name: '2027', kind: 'collection' } });
    renderApp(<Albums />);
    await userEvent.click(await screen.findByRole('button', { name: 'Mais opções' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Nova coleção/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Criar' });
    await userEvent.type(within(dialog).getByLabelText('Nome'), '2027');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST').body).toEqual({ name: '2027', kind: 'collection', parentId: null }));
    expect(await screen.findByText('Coleção "2027" criada')).toBeInTheDocument();
  });

  it('inside an album shows its photos with breadcrumb', async () => {
    mockApi({
      'GET nodes/2': { node: { id: 2, name: 'Galeria', kind: 'album', parentId: 1 }, path: [{ id: 1, name: '2026' }, { id: 2, name: 'Galeria' }], children: [] },
      'GET nodes/2/photos': [photo()],
    });
    renderApp(<Albums />, { path: '/albuns/2', route: '/albuns/:id' });
    expect(await screen.findAllByRole('button', { name: /Foto de/ })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Galeria', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '2026' })).toHaveAttribute('href', '/albuns/1');
  });

  it('an album offers "Tirar do álbum"', async () => {
    const calls = mockApi({
      'GET nodes/4': { node: { id: 4, name: 'Comidas', kind: 'album', parentId: null }, path: [{ id: 4, name: 'Comidas' }], children: [] },
      'GET nodes/4/photos': [photo({ id: 5 })],
      'POST photos/remove': { changed: 1 },
    });
    renderApp(<Albums />, { path: '/albuns/4', route: '/albuns/:id' });
    await hold(await screen.findByRole('button', { name: /Foto de/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Tirar do álbum' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/remove').body).toEqual({ ids: [5], nodeId: 4 }));
  });

  it('deleting an album that still has photos shows why it cannot', async () => {
    mockApi({
      'GET nodes/2': { node: { id: 2, name: 'Galeria', kind: 'album', parentId: 1 }, path: [{ id: 2, name: 'Galeria' }], children: [] },
      'GET nodes/2/photos': [photo()],
      'DELETE nodes/2': () => new Response(JSON.stringify({ error: 'Este álbum ainda guarda fotos. Mova ou apague as fotos antes.' }), { status: 409 }),
    });
    renderApp(<Albums />, { path: '/albuns/2', route: '/albuns/:id' });
    await screen.findAllByRole('button', { name: /Foto de/ });
    await userEvent.click(screen.getByRole('button', { name: 'Mais opções' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Apagar/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Apagar' }));
    expect(await screen.findByText(/ainda guarda fotos/)).toBeInTheDocument();
  });
});

describe('Folders', () => {
  it('deletes a folder with photos after saying what goes to the trash', async () => {
    const calls = mockApi({
      'GET folders/3': { folder: { id: 3, name: 'Viagem', parentId: null, contents: { photos: 5, folders: 1 } }, path: [{ id: 3, name: 'Viagem' }], fullPath: 'Fotos/Viagem', folders: [], photos: [photo()] },
      'GET folders/tree': folderTree,
      'DELETE folders/3': null,
      'GET folders/progress/x': { pct: 50, step: '3/5' },
    });
    renderApp(<Folders />, { path: '/pastas/3', route: '/pastas/:id' });
    await screen.findByRole('heading', { name: 'Viagem' });
    await userEvent.click(screen.getByRole('button', { name: 'Mais opções' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Apagar pasta/ }));
    expect(await screen.findByText(/Os itens dentro da pasta \(5 itens e 1 subpasta\) serão apagados/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Apagar com as fotos' }));
    const call = await waitFor(() => calls.find((c) => c.method === 'DELETE'));
    expect(call.path).toMatch(/^folders\/3\?opId=\w+&withPhotos=1$/);
    expect(await screen.findByText('Pasta "Viagem" apagada')).toBeInTheDocument();
  });

  it('moves photos by dragging them onto a folder', async () => {
    const calls = mockApi({
      'GET folders': { folder: null, path: [], fullPath: 'Fotos', folders: [{ id: 20, name: '2026', photos: 0, folders: 0 }], photos: [photo({ id: 7 })] },
      'GET folders/tree': folderTree,
      'POST photos/move': { changed: 1 },
    });
    renderApp(<Folders />);
    const tile = (await screen.findAllByRole('button', { name: /Foto de/ }))[0];
    const folder = screen.getByRole('link', { name: /2026/ });
    const data = {};
    const dataTransfer = { types: ['application/x-photo-ids'], setData: (k, v) => { data[k] = v; }, getData: (k) => data[k] };
    fireEvent.dragStart(tile, { dataTransfer });
    fireEvent.dragOver(folder, { dataTransfer });
    fireEvent.drop(folder, { dataTransfer });
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/move').body).toEqual({ ids: [7], folderId: 20 }));
    expect(await screen.findByText(/movido para 2026/)).toBeInTheDocument();
  });

  it('opens the upload modal when photos are dropped from the computer', async () => {
    mockApi({
      'GET folders': { folder: null, path: [], fullPath: 'Fotos', folders: [], photos: [photo()] },
      'GET folders/tree': folderTree,
    });
    renderApp(<Folders />);
    await screen.findAllByRole('button', { name: /Foto de/ });
    const files = [new File(['a'], 'a.jpg', { type: 'image/jpeg' }), new File(['x'], 'notas.txt')];
    const dataTransfer = { types: ['Files'], files, items: [] };
    fireEvent.dragEnter(window, { dataTransfer });
    expect(screen.getByText(/Solte para enviar para a pasta principal/)).toBeInTheDocument();
    fireEvent.drop(window, { dataTransfer });
    expect(await screen.findByRole('dialog', { name: 'Enviar 1 item' })).toBeInTheDocument();
  });

  it('lists the OneDrive folders like a file manager and creates one there', async () => {
    const calls = mockApi({
      'GET folders': { folder: null, path: [], fullPath: 'Fotos', folders: [{ id: 20, name: '2026', photos: 0, folders: 3 }], photos: [photo()] },
      'GET folders/tree': folderTree,
      'POST folders': { id: 22, name: 'Viagens' },
    });
    renderApp(<Folders />);
    expect(await screen.findByRole('link', { name: /2026/ })).toHaveAttribute('href', '/pastas/20');
    expect(screen.getByText('3 pastas')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Foto de/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Mais opções' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /Nova pasta/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Nova pasta' });
    await userEvent.type(within(dialog).getByLabelText('Nome'), 'Viagens');
    await userEvent.click(within(dialog).getByRole('option', { name: /2026/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Criar' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'folders' && c.method === 'POST').body).toEqual({ name: 'Viagens', parentId: 20 }));
  });
});

describe('Favorites', () => {
  it('splits favorites by year, without a title for the current year at the top', async () => {
    const year = new Date().getFullYear();
    mockApi({ 'GET photos': [photo({ favorite: true, takenAt: `${year}-01-02T10:00:00` }), photo({ favorite: true, takenAt: '2020-05-02T10:00:00' })] });
    const { container } = renderApp(<Favorites />);
    expect(await screen.findByRole('heading', { name: /2020/ })).toBeInTheDocument();
    expect([...container.querySelectorAll('.year-label')].map((h) => h.textContent)).toEqual(['20201 item']);
  });
});

describe('Menu and its screens', () => {
  it('asks to connect OneDrive when it is not connected', async () => {
    mockApi({ 'GET onedrive/status': { connected: false }, 'GET photos': [] });
    renderApp(<Menu />);
    expect(await screen.findByText('Não conectado · toque para conectar')).toBeInTheDocument();
  });

  it('connects OneDrive with a code and then asks for the root folder', async () => {
    let connected = false;
    let polls = 0;
    const calls = mockApi({
      'GET onedrive/status': () => ({ connected, owner: connected ? 'Dono' : null, root: null,
        import: { state: 'idle', message: null, at: null } }),
      'GET onedrive/changes': [],
      'POST onedrive/login': { userCode: 'ABCD-1234', url: 'https://www.microsoft.com/link', expiresIn: 900, interval: 0.3 },
      'POST onedrive/login/poll': () => {
        polls += 1;
        if (polls < 2) return { state: 'waiting' };
        connected = true;
        return { state: 'connected' };
      },
      'GET onedrive/folders': [{ name: 'Pessoal', path: 'Pessoal' }],
    });
    renderApp(<OneDrive />);
    await userEvent.click(await screen.findByRole('button', { name: 'Conectar OneDrive' }));
    expect(await screen.findByText('ABCD-1234')).toBeInTheDocument();
    expect(await screen.findByText('Dono')).toBeInTheDocument();
    // Sem pasta mãe, já abre a escolha e não importa nada ainda.
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(calls.some((c) => c.path === 'onedrive/import')).toBe(false);
  });

  it('lists the latest OneDrive changes in words', async () => {
    mockApi({ 'GET onedrive/status': { connected: true, owner: 'Dono', root: 'Pessoal/Fotos', import: { state: 'idle' } }, 'GET onedrive/changes': [{ id: 1, action: 'create_album', summary: 'Pasta "Fotos/Peri" criada', createdAt: '2026-12-21T10:00:00+00:00' }] });
    renderApp(<OneDrive />);
    await userEvent.click(await screen.findByRole('button', { name: /Histórico/ }));
    expect(await screen.findByText('Pasta "Fotos/Peri" criada')).toBeInTheDocument();
  });

  it('emptying the trash asks first and says OneDrive keeps them 30 days', async () => {
    const calls = mockApi({ 'GET photos': [photo({ id: 3 })], 'POST trash/empty': { changed: 1 } });
    renderApp(<Trash />);
    await userEvent.click(await screen.findByRole('button', { name: 'Esvaziar' }));
    expect(await screen.findByText(/dá para recuperar pelo site/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Apagar de vez' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'trash/empty').body).toEqual({ ids: [3] }));
  });

  it('shows how many repeated copies there are', async () => {
    mockApi({ 'GET photos/duplicates': [{ photos: [photo(), photo(), photo()] }, { photos: [photo(), photo()] }] });
    renderApp(<Menu />);
    await waitFor(() => expect(screen.getByRole('link', { name: /Repetidas/ })).toHaveTextContent('3'));
  });

  const copies = () => [7, 8].map((id) => ({ ...photo({ id }), filename: `IMG_${id}.jpg`, size: 2400000, folder: '2026', albums: [] }));

  const resolved = (calls) => calls.filter((c) => c.path === 'photos/duplicates/resolve').map((c) => c.body);

  it('starts with the first copy selected; each group applies its own selection and asks before deleting', async () => {
    const other = [photo({ id: 20 }), photo({ id: 21 })].map((p) => ({ ...p, filename: `B_${p.id}.jpg`, size: 1, folder: '2026', albums: [] }));
    const calls = mockApi({ 'GET photos/duplicates': [{ photos: copies() }, { photos: other }], 'POST photos/duplicates/resolve': { changed: 1 } });
    renderApp(<Duplicates />);
    const second = await screen.findByRole('button', { name: 'Manter IMG_8.jpg' });
    const [firstApply, otherApply] = screen.getAllByRole('button', { name: 'Aplicar' });
    const first = screen.getByRole('button', { name: 'Manter IMG_7.jpg' });
    expect(first).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(first);
    expect(firstApply).toBeDisabled(); // nunca apagar todas
    await userEvent.click(second);
    expect(screen.getAllByText('1 fica, 1 vai para a lixeira')).toHaveLength(2);
    expect(otherApply).toBeEnabled();
    await userEvent.click(firstApply);
    expect(resolved(calls)).toEqual([]);
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Apagar' }));
    await waitFor(() => expect(resolved(calls)).toEqual([{ keep: [8], remove: [7] }]));
  });

  it('can keep every copy of a group', async () => {
    const calls = mockApi({ 'GET photos/duplicates': [{ photos: copies() }], 'POST photos/duplicates/resolve': { changed: 0 } });
    renderApp(<Duplicates />);
    await userEvent.click(await screen.findByRole('button', { name: 'Manter IMG_8.jpg' }));
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    await waitFor(() => expect(resolved(calls)).toEqual([{ keep: [7, 8], remove: [] }]));
  });

  it('theme choice is saved and applied', async () => {
    mockApi({});
    renderApp(<Account />);
    const theme = await screen.findByLabelText(/^Tema/);
    await userEvent.click(theme);
    await userEvent.click(screen.getByRole('option', { name: /Claro/ }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
    expect(theme).toHaveTextContent('Claro');
    await userEvent.click(theme);
    await userEvent.click(screen.getByRole('option', { name: /Escuro/ }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('changes the name in a modal from the account screen', async () => {
    const calls = mockApi({ 'PATCH me': (_, body) => ({ id: 1, name: body.name, email: 'dono@exemplo.com' }) });
    renderApp(<Account />);
    await userEvent.click(await screen.findByRole('button', { name: /^Nome/ }));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText('Como você quer ser chamado');
    await userEvent.clear(input);
    await userEvent.type(input, 'Novo nome');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'me' && c.method === 'PATCH').body).toEqual({ name: 'Novo nome' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('Viewer', () => {
  const detail = {
    ...photo({ id: 7 }), filename: 'IMG_7.jpg', size: 2400000, mime: 'image/jpeg', camera: 'samsung Galaxy S24',
    deletedAt: null, folder: { id: 21, path: 'Fotos/2026/Galeria' }, inOneDrive: true, cached: false,
    albums: [{ id: 2, name: 'Peri' }, { id: 4, name: 'Comidas' }],
  };
  const renderViewer = () => renderApp(<Viewer />, { path: '/foto/7', route: '/foto/:id', state: { ids: [6, 7, 8] } });

  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it('a tap hides and shows the menus', async () => {
    mockApi({ 'GET photos/7': detail });
    const { container } = renderViewer();
    // O toque espera um pouco para ver se vem o segundo
    await userEvent.click(await screen.findByRole('button', { name: 'Mostrar ou esconder os menus' }));
    await waitFor(() => expect(container.querySelector('.viewer')).toHaveClass('bare'));
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar ou esconder os menus' }));
    await waitFor(() => expect(container.querySelector('.viewer')).not.toHaveClass('bare'));
  });

  it('a double tap favorites without zoom or hiding the menus', async () => {
    const calls = mockApi({ 'GET photos/7': detail, 'POST photos/favorite': { changed: 1 } });
    const { container } = renderViewer();
    await screen.findByText('20 de dezembro de 2026');
    await userEvent.dblClick(screen.getByRole('button', { name: 'Mostrar ou esconder os menus' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/favorite').body).toEqual({ ids: [7], value: true }));
    expect(container.querySelector('.heart-burst')).toBeInTheDocument();
    expect(container.querySelector('.zoom-layer')).not.toHaveClass('zoomed');
    await new Promise((r) => setTimeout(r, 400));
    expect(container.querySelector('.viewer')).not.toHaveClass('bare');
  });

  it('swiping up shows the info with albums and OneDrive folder', async () => {
    mockApi({ 'GET photos/7': detail });
    const { container } = renderViewer();
    await screen.findByText('20 de dezembro de 2026');
    const viewer = container.querySelector('.viewer');
    fireEvent.touchStart(viewer, { touches: [{ clientX: 100, clientY: 500 }] });
    fireEvent.touchEnd(viewer, { changedTouches: [{ clientX: 100, clientY: 300 }] });
    const info = await screen.findByRole('region', { name: 'Informações da foto' });
    expect(within(info).getByText('Fotos/2026/Galeria')).toBeInTheDocument();
    expect(within(info).getByRole('link', { name: 'Comidas' })).toBeInTheDocument();
    expect(within(info).getByText('samsung Galaxy S24')).toBeInTheDocument();
  });

  it('swiping sideways goes to the next photo', async () => {
    mockApi({ 'GET photos/7': detail, 'GET photos/8': { ...detail, id: 8, filename: 'IMG_8.jpg', takenAt: '2026-11-01T10:00:00' } });
    const { container } = renderViewer();
    await screen.findByText('20 de dezembro de 2026');
    const viewer = container.querySelector('.viewer');
    fireEvent.touchStart(viewer, { touches: [{ clientX: 300, clientY: 300 }] });
    fireEvent.touchEnd(viewer, { changedTouches: [{ clientX: 100, clientY: 310 }] });
    expect(await screen.findByText('1 de novembro de 2026')).toBeInTheDocument();
  });

  it('swiping to the next photo keeps the menus as they were', async () => {
    mockApi({ 'GET photos/7': detail, 'GET photos/8': { ...detail, id: 8, filename: 'IMG_8.jpg', takenAt: '2026-11-01T10:00:00' } });
    const { container } = renderViewer();
    await screen.findByText('20 de dezembro de 2026');
    const stage = screen.getByRole('button', { name: 'Mostrar ou esconder os menus' });
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(stage, { pointerId: 1, clientX: 100, clientY: 310 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 310 });
    await new Promise((r) => setTimeout(r, 400));
    expect(container.querySelector('.viewer')).not.toHaveClass('bare');
  });

  it('downloads the original with its own name', async () => {
    mockApi({ 'GET photos/7': detail });
    let link;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { link = this; });
    renderViewer();
    await screen.findByText(/Galeria/);
    await userEvent.click(screen.getByRole('button', { name: 'Baixar' }));
    expect(link.getAttribute('href')).toBe('/api/photos/7/original');
    expect(link.download).toBe('IMG_7.jpg');
    expect(await screen.findByText('Baixando a foto.')).toBeInTheDocument();
    click.mockRestore();
  });

  it('a photo in the trash has no download', async () => {
    mockApi({ 'GET photos/7': { ...detail, deletedAt: '2026-12-21T10:00:00' } });
    renderViewer();
    await screen.findByRole('button', { name: 'Recuperar da lixeira' });
    expect(screen.queryByRole('button', { name: 'Baixar' })).not.toBeInTheDocument();
  });

  it('heart toggles favorite', async () => {
    const calls = mockApi({ 'GET photos/7': detail, 'POST photos/favorite': { changed: 1 } });
    renderViewer();
    await userEvent.click(await screen.findByRole('button', { name: 'Favorita' }));
    await waitFor(() => expect(calls.find((c) => c.path === 'photos/favorite').body).toEqual({ ids: [7], value: true }));
  });
});
