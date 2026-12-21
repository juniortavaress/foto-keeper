// Rotas do app (os nomes espelham as abas: Fotos, Álbuns, Pastas, Favoritas e Menu) e volta ao topo ao trocar de tela.
// Usado por: app/main.jsx

import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Albums from '../pages/albums/Albums';
import Favorites from '../pages/favorites/Favorites';
import Folders from '../pages/folders/Folders';
import LoosePhotos from '../pages/loose-photos/LoosePhotos';
import Menu from '../pages/menu/Menu';
import OneDrive from '../pages/onedrive/OneDrive';
import Photos from '../pages/photos/Photos';
import Settings from '../pages/settings/Settings';
import Trash from '../pages/trash/Trash';
import Viewer from '../pages/viewer/Viewer';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<Photos />} />
        <Route path="/albuns" element={<Albums />} />
        <Route path="/albuns/sem-album" element={<LoosePhotos />} />
        <Route path="/albuns/:id" element={<Albums />} />
        <Route path="/pastas" element={<Folders />} />
        <Route path="/pastas/:id" element={<Folders />} />
        <Route path="/favoritas" element={<Favorites />} />
        <Route path="/menu" element={<Menu />} />
        <Route path="/menu/onedrive" element={<OneDrive />} />
        <Route path="/menu/lixeira" element={<Trash />} />
        <Route path="/menu/configuracoes" element={<Settings />} />
        <Route path="/foto/:id" element={<Viewer />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
