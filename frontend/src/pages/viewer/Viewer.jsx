// Foto aberta. Um toque esconde ou mostra os menus (sem a tela cheia do navegador: o Android põe um aviso por cima), dois favoritam; deslizar para os lados troca de foto;
// arrastar para cima mostra as informações; para baixo, fecha. As vizinhas carregam antes (1 atrás, 2 à frente).
// Usado por: app/App.jsx

import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { peek, useData } from '../../api/store';
import Loading from '../../shared/components/feedback/Loading';
import {
  IconAddTo, IconBack, IconChevronLeft, IconChevronRight, IconDownload, IconHeart, IconInfo, IconMove, IconRestore, IconShare, IconTrash,
} from '../../shared/components/icons';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import usePhotoActions from '../../shared/hooks/usePhotoActions';
import AddToAlbumModal from '../../shared/ui/modals/photos/AddToAlbumModal';
import MovePhotosModal from '../../shared/ui/modals/photos/MovePhotosModal';
import { useToast } from '../../shared/ui/toast/ToastProvider';
import { longDate, timeOf } from '../../shared/utils/dates';
import { photoUrl } from '../../shared/utils/photos';
import InfoSheet from './components/InfoSheet';
import useZoom from './hooks/useZoom';

const ICON = { size: 22, strokeWidth: 1.8, 'aria-hidden': true };
const SWIPE = 60; // px para contar como deslizar
const SLIDE_MS = 200; // saída da foto ao trocar
const AHEAD = [-1, 1, 2]; // vizinhas que já carregam em boa qualidade

export default function Viewer() {
  const { id } = useParams();
  const photoId = Number(id);
  const navigate = useNavigate();
  const { state } = useLocation();
  const confirm = useConfirm();
  const toast = useToast();
  const actions = usePhotoActions();
  const { data: photo, error } = useData(`photos/${photoId}`);
  // A data já está na grade: aparece junto com a foto, sem esperar o detalhe
  const quick = photo || peek((p) => p.id === photoId);
  const [chrome, setChrome] = useState(true);
  const [info, setInfo] = useState(false);
  const [moving, setMoving] = useState(null);
  const [offset, setOffset] = useState(0);
  const [sharp, setSharp] = useState(null); // id da foto cuja versão boa já carregou
  const [failed, setFailed] = useState(null); // id da foto cuja versão boa falhou (fica a miniatura)

  const [retry, setRetry] = useState(0); // nova tentativa da versão boa quando a conexão trava

  // Conexão travada não dispara load nem error: tenta de novo uma vez e depois fica a miniatura
  useEffect(() => { setRetry(0); }, [photoId]);
  useEffect(() => {
    if (photo?.video || sharp === photoId || failed === photoId) return undefined;
    const timer = setTimeout(() => (retry < 1 ? setRetry(retry + 1) : setFailed(photoId)), 20000);
    return () => clearTimeout(timer);
  }, [photoId, retry, sharp, failed, photo?.video]);

  const touch = useRef(null);
  const [dragY, setDragY] = useState(0); // arrastando para baixo para fechar
  const [leaving, setLeaving] = useState(false);
  const [slide, setSlide] = useState(null); // { x, enter }: foto saindo para o lado ou a nova entrando
  const [heart, setHeart] = useState(null); // { id, n }: n muda a cada toque duplo e o coração aparece de novo

  const ids = state?.ids?.includes(photoId) ? state.ids : [photoId];
  const index = ids.indexOf(photoId);
  const close = () => (state?.ids ? navigate(-1) : navigate('/'));
  // A foto atual desliza para fora e a próxima entra do outro lado
  const go = (step) => {
    const next = ids[index + step];
    if (!next || slide) return;
    setSlide({ x: -step * window.innerWidth });
    setTimeout(() => {
      navigate(`/foto/${next}`, { replace: true, state });
      setSlide({ enter: step > 0 ? 'next' : 'prev' });
    }, SLIDE_MS);
  };
  useEffect(() => { if (slide?.enter) { const t = setTimeout(() => setSlide(null), 260); return () => clearTimeout(t); } return undefined; }, [slide]);

  const zoom = useZoom(photoId, {
    onTap: () => (info ? setInfo(false) : setChrome((c) => !c)),
    onDoubleTap: () => {
      if (!photo || photo.deletedAt) return;
      setHeart((h) => ({ id: photoId, n: (h?.n || 0) + 1 }));
      if (!photo.favorite) actions.favorite([photoId], true).catch(() => {});
    },
  });

  // Baixa antes a versão boa das vizinhas: deslizar já mostra a foto pronta
  const around = AHEAD.map((d) => ids[index + d]).filter(Boolean).join(',');
  useEffect(() => {
    const imgs = (around ? around.split(',') : []).map((n) => {
      const img = new Image();
      img.src = photoUrl(n, 'large');
      return img;
    });
    return () => imgs.forEach((img) => { img.src = ''; });
  }, [around]);

  useEffect(() => {
    const onKey = (e) => {
      if (moving) return;
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'Escape') {
        if (info) setInfo(false);
        else close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Com zoom, o dedo move a foto: deslizar não troca de foto nem fecha
  // Dentro das informações o dedo rola o painel: só fecha arrastando para baixo com ele já no topo
  const onTouchStart = (e) => {
    if (e.touches.length !== 1 || zoom.zoomed) { touch.current = null; return; }
    const sheet = e.target.closest?.('.info-sheet');
    if (sheet && sheet.scrollTop > 0) { touch.current = null; return; }
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, sheet: !!sheet };
  };
  const onTouchMove = (e) => {
    if (!touch.current || info || zoom.busy()) { setOffset(0); setDragY(0); return; }
    const dx = e.touches[0].clientX - touch.current.x;
    const dy = e.touches[0].clientY - touch.current.y;
    if (Math.abs(dx) > Math.abs(dy)) setOffset(dx);
    else setDragY(Math.max(0, dy)); // para baixo, a foto segue o dedo
  };
  const onTouchEnd = (e) => {
    const start = touch.current;
    touch.current = null;
    setOffset(0);
    if (!start || zoom.busy()) { setDragY(0); return; }
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (start.sheet) { setDragY(0); if (dy > SWIPE) setInfo(false); return; }
    if (info) { setDragY(0); if (dy > SWIPE) setInfo(false); return; }
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy)) { setDragY(0); go(dx < 0 ? 1 : -1); }
    else if (dy < -SWIPE) { setDragY(0); setInfo(true); }
    else if (dy > SWIPE) {
      // Sai descendo e some antes de fechar
      setLeaving(true);
      setTimeout(close, SLIDE_MS);
    } else setDragY(0);
  };

  // O navegador baixa direto do OneDrive: vídeo grande não passa pela memória do app
  function download() {
    const a = document.createElement('a');
    a.href = photoUrl(photoId, 'original');
    a.download = photo.filename;
    a.click();
    toast(photo.video ? 'Baixando o vídeo.' : 'Baixando a foto.');
  }

  async function share() {
    try {
      const blob = await fetch(photoUrl(photoId, 'original')).then((r) => r.blob());
      const file = new File([blob], photo.filename, { type: photo.mime });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = photo.filename;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      if (err.name !== 'AbortError') toast('Não foi possível enviar a foto.');
    }
  }

  async function trash() {
    const ok = await confirm({
      title: 'Apagar esta foto?',
      message: 'Vai para a lixeira. Dá para recuperar pelo Menu › Lixeira.',
      confirmLabel: 'Mandar para a lixeira',
    });
    if (!ok) return;
    await actions.trash([photoId]).catch(() => null);
    if (ids[index + 1]) go(1);
    else if (ids[index - 1]) go(-1);
    else close();
  }

  // A miniatura (já no cache da grade), a barra e os botões aparecem na hora, sem esperar os dados
  const deleted = !!photo?.deletedAt;
  const waiting = !error && !photo?.video && sharp !== photoId && failed !== photoId;
  // Imagem que já veio do cache pode terminar antes do onLoad ser ligado
  // Arrastando: segue o dedo; trocando: desliza para fora
  const stageStyle = leaving ? { transform: `translateY(${window.innerHeight * 0.6}px) scale(0.7)`, opacity: 0 }
    : slide?.x !== undefined ? { transform: `translateX(${slide.x}px)`, opacity: 0.4 }
      : offset ? { transform: `translateX(${offset}px)`, transition: 'none' }
        : dragY ? { transform: `translateY(${dragY}px) scale(${Math.max(0.75, 1 - dragY / 1200)})`, transition: 'none' } : undefined;
  // O fundo clareia conforme arrasta para baixo, mostrando que vai fechar
  const fade = leaving ? 0 : dragY ? Math.max(0.2, 1 - dragY / 500) : 1;
  const sharpRef = (img) => { if (img?.complete && img.naturalWidth) setSharp(photoId); };

  return (
    <div className={`viewer ${chrome ? '' : 'bare'} ${info ? 'with-info' : ''} ${dragY || leaving ? 'dragging-down' : ''}`}
      style={{ '--fade': fade }} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
      {error && !photo ? <Loading error={error} /> : photo?.video ? (
        // Vídeo toca direto do OneDrive (o original redireciona para o link de download)
        <div className={`viewer-stage ${slide?.enter ? `enter-${slide.enter}` : ''}`} style={stageStyle}>
          <video key={photoId} src={photoUrl(photoId, 'original')} poster={photoUrl(photoId, 'large')} controls autoPlay playsInline />
        </div>
      ) : (
        <button type="button" className={`viewer-stage ${slide?.enter ? `enter-${slide.enter}` : ''}`} style={stageStyle}
          {...zoom.stageProps} onClick={(e) => { if (e.detail === 0) setChrome((c) => !c); }} // só teclado: o toque vem pelo useZoom
          onContextMenu={(e) => e.preventDefault()} aria-label="Mostrar ou esconder os menus">
          <span className={`zoom-layer ${zoom.zoomed ? 'zoomed' : ''}`} style={zoom.style}>
          {sharp !== photoId && <img className="blurry" src={photoUrl(photoId)} alt="" />}
          {failed !== photoId && (
            <img key={`${photoId}-${retry}`} ref={sharpRef} className={sharp === photoId ? '' : 'loading-sharp'}
              src={photoUrl(photoId, 'large') + (retry ? `?retry=${retry}` : '')}
              alt="Foto" onLoad={() => setSharp(photoId)} onError={() => setFailed(photoId)} />
          )}
          </span>
          {heart?.id === photoId && <IconHeart key={heart.n} className="heart-burst" size={96} strokeWidth={1.5} aria-hidden="true" />}
        </button>
      )}

      {waiting && <span className="sharp-loading" role="status" aria-label="Carregando a foto" />}
      <header className="viewer-bar top-bar">
        <button type="button" className="icon-btn" onClick={close} aria-label="Fechar"><IconBack {...ICON} /></button>
        <div className="when">
          {quick && <strong>{longDate(quick.takenAt)}</strong>}
          {quick && <span>{timeOf(quick.takenAt)}{photo?.folder ? ` · ${photo.folder.path.split('/').pop()}` : ''}</span>}
        </div>
        {!deleted && <button type="button" className="icon-btn download" onClick={download} disabled={!photo} aria-label="Baixar"><IconDownload {...ICON} /></button>}
        <button type="button" className="icon-btn" onClick={() => setInfo(true)} aria-label="Informações"><IconInfo {...ICON} /></button>
      </header>

      {index > 0 && <button type="button" className="icon-btn viewer-nav prev" onClick={() => go(-1)} aria-label="Foto anterior"><IconChevronLeft {...ICON} /></button>}
      {index < ids.length - 1 && <button type="button" className="icon-btn viewer-nav next" onClick={() => go(1)} aria-label="Próxima foto"><IconChevronRight {...ICON} /></button>}

      {!info && <button type="button" className="handle" onClick={() => setInfo(true)} aria-label="Mostrar informações" />}

      <nav className="viewer-bar bottom-bar" aria-label="Ações da foto">
        {deleted ? (
          <button type="button" className="wide" onClick={() => actions.restore([photoId]).then(close, () => {})}>
            <IconRestore {...ICON} />Recuperar da lixeira
          </button>
        ) : (
          <>
            <button type="button" className={photo?.favorite ? 'on' : ''} aria-pressed={!!photo?.favorite} disabled={!photo}
              onClick={() => actions.favorite([photoId], !photo?.favorite).catch(() => {})}>
              <IconHeart {...ICON} />Favorita
            </button>
            <button type="button" onClick={() => setMoving('add')}><IconAddTo {...ICON} />Adicionar</button>
            <button type="button" onClick={() => setMoving('move')}><IconMove {...ICON} />Mover</button>
            <button type="button" onClick={share} disabled={!photo}><IconShare {...ICON} />Enviar</button>
            <button type="button" onClick={trash}><IconTrash {...ICON} />Apagar</button>
          </>
        )}
      </nav>

      {info && photo && <InfoSheet photo={photo} onClose={() => setInfo(false)} />}
      {moving === 'move' && <MovePhotosModal ids={[photoId]} onClose={() => setMoving(null)} />}
      {moving === 'add' && <AddToAlbumModal ids={[photoId]} onClose={() => setMoving(null)} />}
    </div>
  );
}
