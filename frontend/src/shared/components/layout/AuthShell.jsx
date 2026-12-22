// Moldura das telas de entrar e criar conta: marca, título e o formulário no meio da tela.
// Usado por:
//   - pages/auth/login/Login.jsx
//   - pages/auth/register/Register.jsx

export default function AuthShell({ title, subtitle, onSubmit, children, footer }) {
  return (
    <main className="auth-page">
      <form className="auth-card" onSubmit={onSubmit} noValidate>
        <p className="auth-brand mono">PHOTO KEEPER</p>
        <h1>{title}</h1>
        {subtitle && <p className="auth-sub">{subtitle}</p>}
        {children}
      </form>
      {footer && <p className="auth-footer">{footer}</p>}
    </main>
  );
}
