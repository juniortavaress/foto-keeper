// Botão "Enviar fotos" (galeria do celular) e "Enviar pasta" (pasta inteira, com subpastas): abrem o modal de envio.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/folders/Folders.jsx
//   - pages/photos/Photos.jsx

import { useCallback, useRef, useState } from 'react';
import UploadPhotosModal from '../ui/modals/photos/UploadPhotosModal';

const IMAGE = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

/** Devolve { pick, pickFolder, element }: chame pick()/pickFolder() num clique e renderize element na tela.
 *  folderId: pasta sugerida; album: { id, name } para colocar as fotos também nesse álbum. */
export default function usePickPhotos({ folderId = null, album = null } = {}) {
  const input = useRef(null);
  const folderInput = useRef(null);
  const [files, setFiles] = useState(null);

  const pick = useCallback(() => input.current?.click(), []);
  const pickFolder = useCallback(() => folderInput.current?.click(), []);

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

  return { pick, pickFolder, element };
}
