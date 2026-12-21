"""Lê uma foto enviada: tamanho, data e câmera do EXIF, e gera a miniatura e a versão de tela.

Para cada foto ficam três arquivos:
  <token>-o.<ext>   o original, sem mexer (é ele que vai para o OneDrive)
  <token>-l.webp    versão de tela, até 2048 px
  <token>-t.webp    miniatura da grade, até 480 px
"""
import io
from datetime import datetime, timezone

import piexif
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.errors import ApiError

LARGE = 2048
THUMB = 480
FORMATS = {"JPEG": ("jpg", "image/jpeg"), "PNG": ("png", "image/png"), "WEBP": ("webp", "image/webp"),
           "GIF": ("gif", "image/gif"), "HEIF": ("heic", "image/heic")}
EXIF_DATE = (36867, 36868, 306)  # DateTimeOriginal, DateTimeDigitized, DateTime


def _exif_date(exif) -> datetime | None:
    sub = exif.get_ifd(0x8769) if hasattr(exif, "get_ifd") else {}
    for tag in EXIF_DATE:
        raw = sub.get(tag) or exif.get(tag)
        try:
            return datetime.strptime(str(raw).strip("\x00 "), "%Y:%m:%d %H:%M:%S").replace(tzinfo=timezone.utc)
        except (ValueError, TypeError):
            continue
    return None


def _webp(img: Image.Image, size: int) -> bytes:
    copy = img.copy()
    copy.thumbnail((size, size))
    if copy.mode not in ("RGB", "RGBA"):
        copy = copy.convert("RGB")
    buf = io.BytesIO()
    copy.save(buf, "WEBP", quality=82, method=4)
    return buf.getvalue()


def read(data: bytes, fallback_date: datetime | None = None) -> dict:
    try:
        img = Image.open(io.BytesIO(data))
        fmt = img.format
        exif = img.getexif()
        img = ImageOps.exif_transpose(img)
        img.load()
    except (UnidentifiedImageError, OSError):
        raise ApiError("Arquivo não é uma foto que o app consiga abrir (JPG, PNG, WEBP ou GIF).", 415)
    if fmt not in FORMATS:
        raise ApiError("Formato de foto não aceito. Use JPG, PNG, WEBP ou GIF.", 415)
    ext, mime = FORMATS[fmt]
    make, model = str(exif.get(271, "")).strip("\x00 "), str(exif.get(272, "")).strip("\x00 ")
    camera = model if model.lower().startswith(make.lower()) else f"{make} {model}".strip()
    return {
        "ext": ext, "mime": mime, "width": img.width, "height": img.height,
        "taken_at": _exif_date(exif) or fallback_date or datetime.now(timezone.utc),
        "camera": camera or None,
        "large": _webp(img, LARGE), "thumb": _webp(img, THUMB),
    }


def preview(data: bytes, size: int) -> bytes:
    """Converte uma imagem (ex.: miniatura vinda do OneDrive) em webp de até `size` px."""
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError) as e:
        raise ApiError("Não deu para ler a imagem do OneDrive.", 502) from e
    return _webp(ImageOps.exif_transpose(img), size)


def with_date(data: bytes, when: datetime) -> bytes:
    """JPEG com a data da foto trocada no EXIF. Só mexe nos metadados: a imagem não é recomprimida."""
    try:
        exif = piexif.load(data)
    except (ValueError, piexif.InvalidImageDataError):
        exif = {"0th": {}, "Exif": {}, "GPS": {}, "1st": {}, "thumbnail": None}
    stamp = when.strftime("%Y:%m:%d %H:%M:%S").encode()
    exif["0th"][piexif.ImageIFD.DateTime] = stamp
    exif["Exif"][piexif.ExifIFD.DateTimeOriginal] = stamp
    exif["Exif"][piexif.ExifIFD.DateTimeDigitized] = stamp
    out = io.BytesIO()
    piexif.insert(piexif.dump(exif), data, out)
    return out.getvalue()
