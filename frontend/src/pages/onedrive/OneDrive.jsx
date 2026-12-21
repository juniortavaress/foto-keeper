// OneDrive: conectar a conta (login por código), importar as pastas e os álbuns, e o histórico de mudanças.
// Usado por: app/App.jsx

import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { refresh, useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconCloud } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';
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
          // Já traz as pastas e os álbuns, sem precisar de outro toque.
          toast('OneDrive conectado. Importando as fotos…');
          await api.post('onedrive/import').catch((err) => toast(err.message));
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
        Conecte para ver aqui as suas pastas e álbuns do OneDrive. O que você fizer no app acontece lá na hora.
      </p>
      <div className="od-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={start}>Conectar OneDrive</button>
      </div>
    </section>
  );
}

function Connected({ status }) {
  const toast = useToast();
  const confirm = useConfirm();
  const running = status.import.state === 'running';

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
  const importHint = running ? message : state === 'done' ? `Última: ${whenText(at)} · ${message}` : message || 'Ainda não importou';
  // Mesmo formato do Menu: uma linha para cada coisa.
  return (
    <ul className="list menu-list">
      <li>
        <div className="row">
          <span className="dot ok" aria-hidden="true" />
          <span className="grow">{status.owner || 'Conectado'}<small className="mono">{status.root}</small></span>
        </div>
      </li>
      <li>
        <button type="button" disabled={running} onClick={importNow}>
          <span className="grow">{running ? 'Importando…' : 'Importar de novo'}
            <small className={state === 'error' ? 'error-text' : ''}>{importHint}</small>
          </span>
          {running && <span className="loading inline" aria-hidden="true"><span /></span>}
        </button>
      </li>
      <li><button type="button" className="danger" disabled={running} onClick={disconnect}><span className="grow">Desconectar</span></button></li>
    </ul>
  );
}

function History() {
  const { data: changes } = useData('onedrive/changes');
  const [all, setAll] = useState(false);
  if (!changes) return <Loading />;
  if (!changes.length) return <EmptyState icon={IconCloud} title="Nenhuma mudança ainda" subtitle="O que você criar, mover ou apagar por aqui aparece nesta lista." />;
  const shown = all ? changes : changes.slice(0, 5);
  return (
    <>
      <ul className="changes-list">
        {shown.map((c) => (
          <li key={c.id} className="change-item">
            <p>{c.summary}</p>
            <span className="mono">{whenText(c.createdAt)}</span>
          </li>
        ))}
      </ul>
      {changes.length > 5 && (
        <button type="button" className="link-btn more" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver tudo (${changes.length})`}</button>
      )}
    </>
  );
}

export default function OneDrive() {
  const { data: status, error } = useData('onedrive/status');
  return (
    <Layout title="OneDrive" crumbs={[{ to: '/menu', label: 'Menu' }]} small>
      {!status ? <Loading error={error} /> : status.connected ? <Connected status={status} /> : <Connect />}
      <section className="od-history">
        <p className="label">Histórico</p>
        <History />
      </section>
    </Layout>
  );
}
