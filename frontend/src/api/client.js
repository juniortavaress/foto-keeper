// Chamadas a API do backend (/api/...), com envio de foto que informa o progresso.
// Usado por: vários arquivos (17 no total)

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(method, path, body) {
  const isForm = body instanceof FormData;
  const res = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    // O cabeçalho prova ao backend que o pedido veio do próprio app (proteção contra CSRF).
    headers: { 'X-Requested-With': 'photo-keeper', ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !['login', 'register', 'me/password'].includes(path)) window.dispatchEvent(new Event('auth:expired'));
    throw new ApiError((data && data.error) || res.statusText, res.status);
  }
  return data;
}

/** POST a form with a progress callback (fetch cannot report upload progress): onProgress(bytesSent, bytesTotal).
 *  signal (AbortSignal, optional) cancels it: the promise rejects with an ApiError whose status is 'aborted'. */
function upload(path, form, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    signal?.addEventListener('abort', () => { xhr.abort(); reject(new ApiError('cancelado', 'aborted')); });
    xhr.open('POST', '/api/' + path);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', 'photo-keeper');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded, e.total); };
    xhr.onerror = () => reject(new ApiError('network error', 0));
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* no body */ }
      if (xhr.status >= 200 && xhr.status < 300) { resolve(data); return; }
      if (xhr.status === 401) window.dispatchEvent(new Event('auth:expired'));
      reject(new ApiError((data && data.error) || 'upload failed', xhr.status));
    };
    xhr.send(form);
  });
}

export const api = {
  upload,
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body ?? {}),
  put: (path, body) => request('PUT', path, body ?? {}),
  patch: (path, body) => request('PATCH', path, body ?? {}),
  del: (path) => request('DELETE', path),
};
