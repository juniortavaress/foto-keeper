import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// O jsdom não tem estes: as prévias do envio de fotos usam.
URL.createObjectURL ??= () => 'blob:preview';
URL.revokeObjectURL ??= () => {};
// Nem este: a grade usa para achar a foto do meio da tela.
document.elementFromPoint ??= () => null;

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});
