// Endereço dos arquivos de uma foto e textos com plural ("1 foto", "3 fotos").
// Usado por: vários arquivos (11 no total)

/** size: 'thumb' (grade), 'large' (tela cheia) ou 'original' (baixado direto do OneDrive). */
export const photoUrl = (id, size = 'thumb') => `/api/photos/${id}/${size}`;

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const photosText = (n) => plural(n, 'foto', 'fotos');

