// Botão "Enviar fotos" (galeria do celular) e "Enviar pasta" (pasta inteira, com subpastas): abrem o modal de envio.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/folders/Folders.jsx
//   - pages/photos/Photos.jsx

import { useCallback, useRef, useState } from 'react';
import UploadPhotosModal from '../ui/modals/photos/UploadPhotosModal';

const IMAGE = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

// Lê o que foi solto do Explorador: arquivos e pastas inteiras (com o caminho de cada arquivo dentro delas)
function readEntry(entry, path = '') {
  if (entry.isFile) {
    return new Promise((resolve) => entry.file((file) => {
      if (path) Object.defineProperty(file, 'webkitRelativePath', { value: `${path}${file.name}` });
      resolve([file]);
    }, () => resolve([])));
  }
  return new Promise((resolve) => {
    const reader = entry.createReader();
    const all = [];
    // readEntries devolve em lotes: lê até vir vazio
    const next = () => reader.readEntries(async (batch) => {
      if (!batch.length) {
        const nested = await Promise.all(all.map((e) => readEntry(e, `${path}${entry.name}/`)));
        resolve(nested.flat());
        return;
      }
      all.push(...batch);
      next();
    }, () => resolve([]));
    next();
  });
}

export async function filesFromDrop(dataTransfer) {
  const entries = [...(dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return [...(dataTransfer.files || [])].filter((f) => IMAGE.test(f.name));
  const lists = await Promise.all(entries.map((e) => readEntry(e)));
  return lists.flat().filter((f) => IMAGE.test(f.name));
}

/** Devolve { pick, pickFolder, drop, element }: chame pick()/pickFolder() num clique e renderize element na tela.
 *  folderId: pasta sugerida; album: { id, name } para colocar as fotos também nesse álbum. */
export default function usePickPhotos({ folderId = null, album = null } = {}) {
  const input = useRef(null);
  const folderInput = useRef(null);
  const [files, setFiles] = useState(null);

  const pick = useCallback(() => input.current?.click(), []);
  const pickFolder = useCallback(() => folderInput.current?.click(), []);
  // Fotos ou pasta soltas do Explorador: abre o mesmo modal (sem a pergunta do navegador)
  const drop = useCallback(async (dataTransfer) => {
    const chosen = await filesFromDrop(dataTransfer);
    if (chosen.length) setFiles(chosen);
  }, []);

  const element = (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden data-testid="pick-photos"
        onChange={(e) => {
          const chosen = [...e.target.files];
          e.target.value = ''; // escolher as mesmas fotos de novo também dispara
          if (chosen.length) setFiles(chosen);
        }} />
      <input ref={folderInput} type="file" webkitdirectory="" multiple hidden data-testid="pick-folder"
        onChange={(e) => {
          // Só imagens; o caminho dentro da pasta (webkitRelativePath) vira as subpastas no OneDrive
          const chosen = [...e.target.files].filter((f) => IMAGE.test(f.name));
          e.target.value = '';
          if (chosen.length) setFiles(chosen);
        }} />
      {files && <UploadPhotosModal files={files} folderId={folderId} album={album} onClose={() => setFiles(null)} />}
    </>
  );

  return { pick, pickFolder, drop, element };
}
