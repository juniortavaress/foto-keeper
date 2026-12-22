// Rotas de quem ainda não entrou: criar conta e, em qualquer outro endereço, a tela de entrar.
// Usado por: app/Providers.jsx

import { Route, Routes } from 'react-router-dom';
import Login from '../pages/auth/login/Login';
import Register from '../pages/auth/register/Register';

export default function SignedOutRoutes() {
  return (
    <Routes>
      <Route path="/criar-conta" element={<Register />} />
      <Route path="*" element={<Login />} />
    </Routes>
  );
}
