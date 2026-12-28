// OneDrive: conectar a conta (login por código), pasta mãe, sincronizar e o histórico de mudanças.
// Usado por: app/App.jsx

import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { refresh, useData } from '../../api/store';
import Loading from '../../shared/components/feedback/Loading';
import { IconChevronRight, IconRefresh } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
import ChooseRootModal from '../../shared/ui/modals/onedrive/ChooseRootModal';
import HistoryModal from '../../shared/ui/modals/onedrive/HistoryModal';
import { useConfirm } from '../../shared/confirm/ConfirmContext';
import { useToast } from '../../shared/ui/toast/ToastProvider';

// Hora em que a mudança foi feita, no fuso do aparelho ("21 de dez., 07:30").
const whenText = (iso) => new Date(iso).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Depois de importar, tudo que o app mostra pode ter mudado.
const reloadAll = () => refresh(() => true);

function Connect() {
  const toast = useToast();
  const [code, setCode] = useState(null);
  const [busy, setBusy] = useState(false);

  // Pergunta ao backend, no ritmo que a Microsoft pede, se o código já foi digitado.
  useEffect(() => {
    if (!code) return undefined;
    const timer = setInterval(async () => {
      try {
        const { state } = await api.post('onedrive/login/poll');
        if (state === 'waiting') return;
        clearInterval(timer);
        setCode(null);
        if (state === 'connected') {
          // Antes de importar, a pessoa escolhe qual pasta do OneDrive o app espelha.
          toast('OneDrive conectado. Escolha a pasta das suas fotos.');
          refresh((k) => k === 'onedrive/status');
        } else toast(state === 'expired' ? 'O código venceu. Peça outro.' : 'O login foi recusado.');
      } catch (err) {
        clearInterval(timer);
        setCode(null);
        toast(err.message);
      }
    }, code.interval * 1000);
    return () => clearInterval(timer);
  }, [code, toast]);

  async function start() {
    setBusy(true);
    try {
      setCode(await api.post('onedrive/login'));
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (code) {
    return (
      <section className="od-card">
        <p className="od-title">Digite este código no site da Microsoft</p>
        <p className="device-code mono">{code.userCode}</p>
        <div className="od-actions">
          <a className="btn primary" href={code.url} target="_blank" rel="noreferrer">Abrir o site</a>
          <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(code.userCode).then(() => toast('Código copiado'))}>
            Copiar código
          </button>
        </div>
        <p className="od-note">Esperando você entrar… O código vale {Math.round(code.expiresIn / 60)} minutos.</p>
      </section>
    );
  }
  return (
    <section className="od-card">
      <p className="od-title"><span className="dot" />Não conectado</p>
      <p className="od-note">
        Conecte para ver aqui as suas pastas do OneDrive. O que você fizer no app acontece lá na hora.
      </p>
      <div className="od-actions">
        <button type="button" className="btn primary" aria-busy={busy} disabled={busy} onClick={start}>Conectar OneDrive</button>
      </div>
    </section>
  );
}

function Connected({ status }) {
  const toast = useToast();
  const confirm = useConfirm();
  const running = status.import.state === 'running';
  const [choosing, setChoosing] = useState(!status.root);  // sem pasta mãe: já abre a escolha

  // Enquanto importa, atualiza o andamento a cada 2 s; no fim recarrega as telas.
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(async () => {
      const [next] = await refresh((k) => k === 'onedrive/status');
      if (next?.import.state !== 'running') {
        clearInterval(timer);
        reloadAll();
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [running]);

  async function importNow() {
    try {
      await api.post('onedrive/import');
      refresh((k) => k === 'onedrive/status');
    } catch (err) {
      toast(err.message);
    }
  }

  async function disconnect() {
    const ok = await confirm({ title: 'Desconectar o OneDrive?', message: 'As fotos importadas continuam no app. Para ver as miniaturas novas, conecte de novo.' });
    if (!ok) return;
    await api.post('onedrive/logout');
    refresh((k) => k === 'onedrive/status');
  }

  const { state, message, at } = status.import;
  const syncHint = running ? message : state === 'done' ? `${message} · ${whenText(at)}` : message || 'Ainda não sincronizou';

  async function changeRoot(path) {
    await api.post('onedrive/root', { path });
    refresh((k) => k === 'onedrive/status');
  }

  // Cartão da conta: quem está ligado, a pasta mãe e o botão de sincronizar
  return (
    <section className="od-card">
      <div className="od-head">
        <span className="dot ok" aria-hidden="true" />
        <div className="grow"><p className="od-title">Conectado</p><p className="od-note">{status.owner}</p></div>
        <button type="button" className="link-btn danger" disabled={running} onClick={disconnect}>Desconectar</button>
      </div>
      <div className="od-row">
        <div className="grow"><p className="label">Pasta mãe</p>
          <p className="mono">{status.root || 'Escolha a pasta com as suas fotos'}</p></div>
        <button type="button" className={`btn small ${status.root ? '' : 'primary'}`} disabled={running} onClick={() => setChoosing(true)}>
          {status.root ? 'Trocar' : 'Escolher'}</button>
      </div>
      <div className="od-row">
        <div className="grow"><p className="label">Sincronização</p>
          <p className={state === 'error' ? 'error-text' : ''}>{syncHint}</p></div>
        <button type="button" className="icon-btn" title="Sincronizar agora" aria-label="Sincronizar agora" disabled={running || !status.root} onClick={importNow}>
          <IconRefresh size={20} className={running ? 'spinning' : ''} aria-hidden="true" />
        </button>
      </div>
      <HistoryRow />
      {choosing && <ChooseRootModal current={status.root} onChoose={changeRoot} onClose={() => setChoosing(false)} />}
    </section>
  );
}

// Linha do histórico: mostra quantas mudanças e abre a lista numa janela
function HistoryRow() {
  const { data: changes } = useData('onedrive/changes');
  const [open, setOpen] = useState(false);
  const count = changes?.length || 0;
  return (
    <>
      <button type="button" className="od-row od-link" onClick={() => setOpen(true)}>
        <span className="grow"><span className="label">Histórico</span>
          <span className="od-sub">{!changes ? '…' : count ? `${count} ${count === 1 ? 'mudança' : 'mudanças'} feitas no OneDrive` : 'Nenhuma mudança ainda'}</span></span>
        <IconChevronRight size={18} className="muted" aria-hidden="true" />
      </button>
      {open && <HistoryModal changes={changes || []} onClose={() => setOpen(false)} />}
    </>
  );
}

export default function OneDrive() {
  const { data: status, error } = useData('onedrive/status');
  return (
    <Layout title="OneDrive" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      {!status ? <Loading error={error} /> : status.connected ? <Connected status={status} /> : <Connect />}
    </Layout>
  );
}
