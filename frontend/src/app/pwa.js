// Registro do service worker (PWA): deixa o site instalável e legível offline.
// Usado por: app/main.jsx

// Só em produção: no dev o hot-reload nunca vai para o cache.
export function registerPwa() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
