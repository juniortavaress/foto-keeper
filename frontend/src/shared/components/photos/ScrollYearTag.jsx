// Etiqueta com o ano das fotos à vista: aparece enquanto a pessoa rola e some logo depois de parar.
// Usado por: shared/components/photos/PhotoGrid.jsx

import { useEffect, useState } from 'react';

const HIDE_AFTER = 900; // ms parado até sumir

/** rootRef: a grade; cada ano dela é um <section data-year>. */
export default function ScrollYearTag({ rootRef }) {
  const [year, setYear] = useState(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let timer;
    const onScroll = () => {
      const sections = rootRef.current?.querySelectorAll('section[data-year]') || [];
      // O ano é o da última seção que já passou do topo (abaixo do cabeçalho)
      let current = sections[0]?.dataset.year || null;
      for (const s of sections) {
        if (s.getBoundingClientRect().top <= 120) current = s.dataset.year;
        else break;
      }
      setYear(current);
      setShown(window.scrollY > 80);
      clearTimeout(timer);
      timer = setTimeout(() => setShown(false), HIDE_AFTER);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); clearTimeout(timer); };
  }, [rootRef]);

  if (!year) return null;
  return <div className={`scroll-year ${shown ? 'on' : ''}`} aria-hidden="true">{year}</div>;
}
