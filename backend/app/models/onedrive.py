"""Mudanças feitas no app que ainda precisam chegar ao OneDrive (fila da sincronização)."""
from app.core.extensions import db
from app.core.tenant import owned
from app.models.library import now


@owned
class PendingChange(db.Model):
    __tablename__ = "pending_changes"

    id = db.Column(db.Integer, primary_key=True)
    action = db.Column(db.String(40), nullable=False)  # ex.: create_folder, move_file, add_to_album
    payload = db.Column(db.JSON, nullable=False, default=dict)
    summary = db.Column(db.String(300), nullable=False)  # frase para a pessoa ler antes de aplicar
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=now)
    applied_at = db.Column(db.DateTime(timezone=True))
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)


@owned
class OneDriveAccount(db.Model):
    """A conta do OneDrive de cada usuário (uma por usuário). Guarda o acesso e o andamento da importação."""

    __tablename__ = "onedrive_account"

    id = db.Column(db.Integer, primary_key=True)
    owner = db.Column(db.String(120))  # nome mostrado na tela
    access_token = db.Column(db.Text)
    refresh_token = db.Column(db.Text)
    expires_at = db.Column(db.DateTime(timezone=True))
    device_code = db.Column(db.Text)  # login por código em andamento
    import_state = db.Column(db.String(12), nullable=False, default="idle")  # idle, running, done, error
    import_message = db.Column(db.String(300))
    imported_at = db.Column(db.DateTime(timezone=True))
    delta_link = db.Column(db.Text)  # onde o OneDrive conta o que mudou desde a última sincronização
    root_path = db.Column(db.String(500))  # pasta mãe escolhida pelo usuário; vazio = ainda não escolheu
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
