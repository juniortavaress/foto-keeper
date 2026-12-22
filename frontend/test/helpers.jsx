import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import Providers from '../src/app/Providers';
import { resetCache } from '../src/api/store';

/** Backend de mentira: routes é {"GET nodes": dados | (path, body) => dados}. Guarda cada chamada. */
export function mockApi(routes, { loggedIn = true } = {}) {
  const calls = [];
  const user = loggedIn ? { id: 1, name: 'Dono', email: 'dono@exemplo.com' } : null;
  const table = { 'GET me': { loggedIn, user }, ...routes };
  globalThis.fetch = vi.fn(async (url, opts = {}) => {
    const method = opts.method || 'GET';
    const path = String(url).replace(/^\/api\//, '');
    const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
    calls.push({ method, path, body, csrf: opts.headers?.['X-Requested-With'] });
    const key = `${method} ${path}`;
    const handler = key in table ? table[key] : table[`${method} ${path.split('?')[0]}`];
    if (handler === undefined) return new Response(JSON.stringify({ error: 'nope' }), { status: 404 });
    const data = await (typeof handler === 'function' ? handler(path, body) : handler);
    if (data instanceof Response) return data;
    return data === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(data), { status: 200 });
  });
  // Envio de fotos vai por XMLHttpRequest (para a barra de progresso); cai no mesmo backend de mentira.
  globalThis.XMLHttpRequest = class FakeXHR {
    upload = {};
    headers = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(name, value) { this.headers[name] = value; }
    async send(body) {
      try {
        const res = await globalThis.fetch(this.url, { method: this.method, body, headers: this.headers });
        this.status = res.status;
        this.responseText = await res.text();
        this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 1 });
        this.onload?.();
      } catch { this.onerror?.(); }
    }
  };
  return calls;
}

/** Monta a tela com os contextos do app. `route` é o padrão da rota (ex.: '/albuns/:id'). */
export function renderApp(ui, { path = '/', route = '*', state } = {}) {
  resetCache();
  return render(
    <MemoryRouter initialEntries={[state ? { pathname: path, state } : path]}>
      <Providers>
        <Routes>
          <Route path={route} element={ui} />
          <Route path="/foto/:id" element={<p>tela da foto</p>} />
          <Route path="/albuns/:id" element={<p>tela do álbum</p>} />
          <Route path="/menu" element={<p>tela do menu</p>} />
        </Routes>
      </Providers>
    </MemoryRouter>,
  );
}

let nextId = 1;

export const photo = (over = {}) => {
  const id = over.id ?? nextId++;
  return { id, token: `t${id}`, takenAt: '2026-12-20T10:30:00', favorite: false, w: 1200, h: 900, ...over };
};

export const node = (over = {}) => ({
  id: 1, name: '2026', kind: 'collection', covers: [], photos: 0, collections: 0, albums: 0, ...over,
});

export const tree = [
  { id: 1, name: '2026', kind: 'collection', children: [
    { id: 2, name: 'Galeria', kind: 'album', children: [] },
    { id: 3, name: 'Peri', kind: 'album', children: [] },
  ] },
  { id: 4, name: 'Comidas', kind: 'album', children: [] },
];

export const folderTree = [
  { id: 20, name: '2026', children: [{ id: 21, name: 'Galeria', children: [] }] },
];
