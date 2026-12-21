"""Cache das imagens no disco (backend/data/photos): miniaturas e versões de tela vindas do OneDrive.

O original mora só no OneDrive. O cache se limpa sozinho:
- versão de tela (-l.webp) sem uso há mais de LARGE_MAX_AGE some;
- passando do limite total, vai embora o que foi usado há mais tempo.
"""
import os
import time


class StorageError(RuntimeError):
    pass


class PhotoCache:
    PRUNE_EVERY = 50  # confere o tamanho a cada tantas imagens novas

    def __init__(self, directory: str, max_bytes: int, large_max_age: int):
        self.directory = directory
        self.max_bytes = max_bytes
        self.large_max_age = large_max_age
        self.saves = 0
        os.makedirs(directory, exist_ok=True)
        self.prune()

    def _path(self, name: str) -> str:
        return os.path.join(self.directory, name)

    def read(self, name: str) -> bytes:
        path = self._path(name)
        try:
            with open(path, "rb") as fh:
                data = fh.read()
            os.utime(path)  # marca como usado agora (a limpeza tira o mais antigo)
            return data
        except OSError as e:
            raise StorageError("não está no cache") from e

    def has(self, name: str) -> bool:
        return os.path.exists(self._path(name))

    def save(self, name: str, data: bytes) -> None:
        with open(self._path(name), "wb") as fh:
            fh.write(data)
        self.saves += 1
        if self.saves % self.PRUNE_EVERY == 0:
            self.prune()

    def delete(self, names) -> None:
        for name in names:
            try:
                os.remove(self._path(name))
            except OSError:
                pass

    def prune(self) -> None:
        now = time.time()
        files = []
        for entry in os.scandir(self.directory):
            if not entry.is_file():
                continue
            st = entry.stat()
            if entry.name.endswith("-l.webp") and now - st.st_mtime > self.large_max_age:
                self.delete([entry.name])
            else:
                files.append((st.st_mtime, st.st_size, entry.name))
        total = sum(size for _, size, _ in files)
        for _, size, name in sorted(files):
            if total <= self.max_bytes:
                break
            self.delete([name])
            total -= size


def from_config(config) -> PhotoCache:
    return PhotoCache(config["PHOTO_DIR"], config["PHOTO_CACHE_MB"] * 1024 * 1024, config["PHOTO_CACHE_LARGE_AGE"])
