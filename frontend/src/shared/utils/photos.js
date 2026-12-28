// Endereço dos arquivos de uma foto e textos com plural ("1 foto", "3 fotos").
// Usado por: vários arquivos (12 no total)

/** size: 'thumb' (grade), 'large' (tela cheia) ou 'original' (baixado direto do OneDrive). */
export const photoUrl = (id, size = 'thumb') => `/api/photos/${id}/${size}`;

/** Duração do vídeo em segundos como "0:12" ou "1:02:05". */
export function durationText(total) {
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Fotos e vídeos contam juntos: "itens"
export const photosText = (n) => plural(n, 'item', 'itens');

