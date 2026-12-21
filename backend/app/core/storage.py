"""Onde os arquivos das fotos ficam: no disco (local) ou num bucket privado do Supabase Storage (produção)."""
import json
import logging
import os
import urllib.error
import urllib.request

log = logging.getLogger(__name__)


class StorageError(RuntimeError):
    pass


class LocalStorage:
    """Arquivos no disco, em backend/data/photos."""

    def __init__(self, directory: str):
        self.directory = directory
        os.makedirs(directory, exist_ok=True)

    def save(self, name: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        with open(os.path.join(self.directory, name), "wb") as fh:
            fh.write(data)

    def read(self, name: str) -> bytes:
        try:
            with open(os.path.join(self.directory, name), "rb") as fh:
                return fh.read()
        except OSError as e:
            raise StorageError("arquivo não encontrado") from e

    def delete(self, names) -> None:
        for name in names:
            try:
                os.remove(os.path.join(self.directory, name))
            except OSError:
                pass


class SupabaseStorage:
    """Supabase Storage pela API REST (sem SDK). Bucket privado: leitura também usa a chave."""

    def __init__(self, base_url: str, key: str, bucket: str):
        self.base = base_url.rstrip("/")
        self.key = key
        self.bucket = bucket

    def _headers(self, extra: dict) -> dict:
        headers = {"apikey": self.key, **extra}
        if not self.key.startswith("sb_"):  # chaves antigas (JWT) também vão no Authorization
            headers["Authorization"] = f"Bearer {self.key}"
        return headers

    def _call(self, method: str, path: str, body: bytes | None, headers: dict) -> None:
        req = urllib.request.Request(self.base + path, data=body, method=method, headers=self._headers(headers))
        try:
            with urllib.request.urlopen(req, timeout=20):
                return
        except urllib.error.HTTPError as e:
            raise StorageError(f"storage respondeu {e.code}") from e
        except (urllib.error.URLError, TimeoutError) as e:
            raise StorageError("storage fora do ar") from e

    def save(self, name: str, data: bytes, content_type: str = "application/octet-stream") -> None:
        self._call("POST", f"/storage/v1/object/{self.bucket}/{name}", data, {
            "Content-Type": content_type, "x-upsert": "true", "cache-control": "max-age=31536000",
        })

    def read(self, name: str) -> bytes:
        req = urllib.request.Request(f"{self.base}/storage/v1/object/{self.bucket}/{name}", headers=self._headers({}))
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return resp.read()
        except (urllib.error.URLError, TimeoutError) as e:
            raise StorageError("storage fora do ar") from e

    def delete(self, names) -> None:
        names = list(names)
        if names:
            self._call("DELETE", f"/storage/v1/object/{self.bucket}", json.dumps({"prefixes": names}).encode(),
                       {"Content-Type": "application/json"})



def from_config(config) -> "LocalStorage | SupabaseStorage":
    if config.get("SUPABASE_URL") and config.get("SUPABASE_SERVICE_KEY"):
        return SupabaseStorage(config["SUPABASE_URL"], config["SUPABASE_SERVICE_KEY"],
                               config.get("SUPABASE_BUCKET") or "photos")
    return LocalStorage(config["PHOTO_DIR"])
