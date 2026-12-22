// Todos os contextos do app juntos: tema, avisos, confirmação, sessão e a bolha das dicas.
// Usado por: app/main.jsx

import { AuthProvider } from '../shared/auth/AuthContext';
import { ConfirmProvider } from '../shared/confirm/ConfirmContext';
import { ThemeProvider } from '../shared/theme/ThemeContext';
import { ToastProvider } from '../shared/ui/toast/ToastProvider';
import TooltipProvider from '../shared/ui/tooltip/TooltipProvider';
import SignedOutRoutes from './SignedOutRoutes';

export default function Providers({ children }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider signedOut={<SignedOutRoutes />}>{children}</AuthProvider>
          <TooltipProvider />
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
