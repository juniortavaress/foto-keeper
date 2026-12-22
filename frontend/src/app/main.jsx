// Ponto de entrada: monta o app com as rotas e os contextos, carrega os estilos e o modo app (PWA).

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import Providers from './Providers';
import { registerPwa } from './pwa';
import '../styles/global/base.css';
import '../styles/global/buttons.css';
import '../styles/global/feedback.css';
import '../styles/global/tooltip.css';
import '../styles/layout/layout.css';
import '../styles/photos/photos.css';
import '../styles/modals/modals.css';
import '../styles/pages/viewer.css';
import '../styles/pages/menu.css';
import '../styles/auth/auth.css';
import '../styles/global/motion.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Providers>
        <App />
      </Providers>
    </BrowserRouter>
  </StrictMode>,
);

registerPwa();
