// Botão "Enviar fotos": abre a galeria do celular e, escolhidas as fotos, o modal de envio.
// Usado por:
//   - pages/albums/Albums.jsx
//   - pages/folders/Folders.jsx
//   - pages/photos/Photos.jsx

import { useCallback, useRef, useState } from 'react';
import UploadPhotosModal from '../ui/modals/photos/UploadPhotosModal';

/** Devolve { pick, element }: chame pick() num clique e renderize element na tela.
 *  folderId: pasta sugerida; album: { id, name } para colocar as fotos também nesse álbum. */
export default function usePickPhotos({ folderId = null, album = null } = {}) {
  const input = useRef(null);
  const [files, setFiles] = useState(null);

  const pick = useCallback(() => input.current?.click(), []);

  const element = (
    <>
      <input ref={input} type="file" accept="image/*" multiple hidden data-testid="pick-photos"
        onChange={(e) => {
          const chosen = [...e.target.files];
          e.target.value = ''; // escolher as mesmas fotos de novo também dispara
          if (chosen.length) setFiles(chosen);
        }} />
      {files && <UploadPhotosModal files={files} folderId={folderId} album={album} onClose={() => setFiles(null)} />}
    </>
  );

  return { pick, element };
}
