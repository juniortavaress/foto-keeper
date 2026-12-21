// Mudanças para o OneDrive: tudo que foi feito no app e ainda vai ser aplicado lá, em palavras.
// Usado por: app/App.jsx

import { useData } from '../../api/store';
import EmptyState from '../../shared/components/feedback/EmptyState';
import Loading from '../../shared/components/feedback/Loading';
import { IconCloud } from '../../shared/components/icons';
import Layout from '../../shared/components/layout/Layout';

// Hora em que a mudança foi feita, no fuso do aparelho ("21 de dez., 07:30").
const whenText = (iso) => new Date(iso).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function OneDrive() {
  const { data: changes, error } = useData('onedrive/changes');
  return (
    <Layout title="Mudanças para o OneDrive" back="/menu" small tabs={false}>
      {!changes ? <Loading error={error} /> : changes.length ? (
        <>
          <p className="page-note">
            O OneDrive ainda não está conectado. Quando estiver, estas mudanças serão aplicadas lá, na ordem,
            depois de você conferir.
          </p>
          <div className="changes-list">
            {changes.map((c) => (
              <div key={c.id} className="change-item">
                <p>{c.summary}</p>
                <span className="mono">{whenText(c.createdAt)}</span>
              </div>
            ))}
          </div>
        </>
      ) : <EmptyState icon={IconCloud} title="Nada esperando" subtitle="Tudo que você mudar aqui aparece nesta lista antes de ir para o OneDrive." />}
    </Layout>
  );
}
