// Bloco "No aparelho": chaves das miniaturas e das favoritas guardadas no celular, com o andamento e o espaço.
// Usado por: pages/account/Account.jsx

import { useEffect, useState } from 'react';
import { useConfirm } from '../../../shared/confirm/ConfirmContext';
import { useToast } from '../../../shared/ui/toast/ToastProvider';
import {
  favoriteVideos, favoritesUsage, formatBytes, lastUsage, offlineAvailable, offlineOn, setOfflineOn, syncFavorites, thumbUsage, watchThumbDownload,
} from '../../../shared/utils/offlineCache';
import { photosText } from '../../../shared/utils/photos';

// Linha com chave liga/desliga: a linha toda alterna
function SwitchRow({ label, hint, checked, onToggle }) {
  return (
    <button type="button" className="settings-row" role="switch" aria-checked={checked} onClick={onToggle}>
      <span className="grow">{label}<small>{hint}</small></span>
      <span className="switch" aria-checked={checked} aria-hidden="true" />
    </button>
  );
}

export default function DeviceSettings() {
  const toast = useToast();
  const confirm = useConfirm();
  const [on, setOn] = useState(() => ({ thumbs: offlineOn('thumbs'), favorites: offlineOn('favorites') }));
  const [usage, setUsage] = useState(() => lastUsage('thumbs')); // { count, bytes } das miniaturas no aparelho
  const [favUsage, setFavUsage] = useState(() => lastUsage('favorites')); // { count, bytes } das favoritas no aparelho
  const [favProgress, setFavProgress] = useState(null);
  const [progress, setProgress] = useState(null); // [feitas, total] enquanto baixa

  const refreshUsage = () => {
    thumbUsage().then(setUsage).catch(() => {});
    favoritesUsage().then(setFavUsage).catch(() => {});
  };
  useEffect(() => {
    refreshUsage();
    // Confere as favoritas mostrando o andamento (se já estiver tudo lá, termina na hora)
    syncFavorites((done, total) => setFavProgress(done < total ? [done, total] : null))
      .catch(() => {}).finally(() => { setFavProgress(null); refreshUsage(); });
    // O download continua ao sair da tela; aqui só se acompanha
    let wasRunning = false;
    return watchThumbDownload((p) => {
      setProgress(p);
      if (wasRunning && !p) refreshUsage();
      wasRunning = !!p;
    });
  }, []);

  async function toggle(name) {
    if (!offlineAvailable()) { toast('Só funciona no app publicado (instalado ou aberto pelo site).'); return; }
    const value = !on[name];
    if (!value) {
      // Desligar apaga do aparelho: diz quanto sai antes
      const u = name === 'thumbs' ? usage : favUsage;
      const ok = await confirm({
        title: name === 'thumbs' ? 'Desligar as miniaturas no aparelho?' : 'Desligar as favoritas no aparelho?',
        message: u ? `${photosText(u.count)} (${formatBytes(u.bytes)}) saem do aparelho.` : 'O que está guardado sai do aparelho.',
        confirmLabel: 'Desligar e apagar',
      });
      if (!ok) return;
    }
    setOn((o) => ({ ...o, [name]: value }));
    await setOfflineOn(name, value, toast).catch(() => {});
    if (name === 'favorites' && value) {
      // Ligou: mostra o andamento das que faltam
      await syncFavorites((done, total) => setFavProgress(done < total ? [done, total] : null)).catch(() => {});
      setFavProgress(null);
    }
    refreshUsage();
    if (!value) toast(name === 'thumbs' ? 'Miniaturas apagadas do aparelho.' : 'Favoritas apagadas do aparelho.');
  }

  const usageText = (u) => (u ? `${photosText(u.count)} · ${formatBytes(u.bytes)}` : 'Contando o que está no aparelho…');
  const thumbHint = !offlineAvailable() ? 'Só no app publicado' : !on.thumbs ? 'Desligado · abre só com internet'
    : progress ? (progress[1] ? `Baixando ${progress[0]} de ${progress[1]}…` : 'Buscando a lista de fotos…') : usageText(usage);
  const favHint = !offlineAvailable() ? 'Só no app publicado' : !on.favorites ? 'Desligado · abre só com internet'
    : favProgress ? `Baixando ${favProgress[0]} de ${favProgress[1]}…`
      : `${usageText(favUsage)}${favUsage && favoriteVideos() ? ' · vídeos só com internet' : ''}`;

  return (
    <section className="settings-group" aria-labelledby="device-title">
      <h2 id="device-title" className="settings-title">No aparelho</h2>
      <div className="settings-box">
        <SwitchRow label="Miniaturas" hint={thumbHint} checked={on.thumbs} onToggle={() => toggle('thumbs')} />
        <SwitchRow label="Favoritas" hint={favHint} checked={on.favorites} onToggle={() => toggle('favorites')} />
      </div>
    </section>
  );
}
