// Rotas do app (os nomes espelham as abas: Fotos, Álbuns, Pastas, Favoritas e Menu), volta ao topo ao trocar de tela
// e sincroniza com o OneDrive enquanto está aberto.
// Usado por: app/main.jsx

import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Account from '../pages/account/Account';
import Albums from '../pages/albums/Albums';
import Duplicates from '../pages/duplicates/Duplicates';
import Favorites from '../pages/favorites/Favorites';
import Folders from '../pages/folders/Folders';
import LoosePhotos from '../pages/loose-photos/LoosePhotos';
import Menu from '../pages/menu/Menu';
import OneDrive from '../pages/onedrive/OneDrive';
import Photos from '../pages/photos/Photos';
import Trash from '../pages/trash/Trash';
import Viewer from '../pages/viewer/Viewer';
import useOneDriveSync from '../shared/hooks/useOneDriveSync';

// Abrir uma foto por cima da tela não conta como trocar de tela: a de trás fica onde estava
function ScrollToTop({ pathname }) {
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  useOneDriveSync();
  const location = useLocation();
  // Foto aberta a partir de uma tela: a tela continua montada por trás (aparece ao arrastar para baixo)
  const background = location.state?.background;
  return (
    <>
      <ScrollToTop pathname={(background || location).pathname} />
      <Routes location={background || location}>
        <Route path="/" element={<Photos />} />
        <Route path="/albuns" element={<Albums />} />
        <Route path="/albuns/sem-album" element={<LoosePhotos />} />
        <Route path="/albuns/:id" element={<Albums />} />
        <Route path="/pastas" element={<Folders />} />
        <Route path="/pastas/:id" element={<Folders />} />
        <Route path="/favoritas" element={<Favorites />} />
        <Route path="/menu" element={<Menu />} />
        <Route path="/menu/conta" element={<Account />} />
        <Route path="/menu/onedrive" element={<OneDrive />} />
        <Route path="/menu/repetidas" element={<Duplicates />} />
        <Route path="/menu/lixeira" element={<Trash />} />
        <Route path="/foto/:id" element={<Viewer />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {background && (
        <Routes>
          <Route path="/foto/:id" element={<Viewer />} />
        </Routes>
      )}
    </>
  );
}
