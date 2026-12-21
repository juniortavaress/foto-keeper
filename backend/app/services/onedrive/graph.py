"""Chamadas HTTP à Microsoft (login e Microsoft Graph), sem SDK. Os testes trocam `send` por um falso."""
import json
import urllib.error
import urllib.parse
import urllib.request

from app.core.errors import ApiError

LOGIN = "https://login.microsoftonline.com/consumers/oauth2/v2.0"
API = "https://graph.microsoft.com/v1.0"


def send(method: str, url: str, form: dict | None = None, token: str | None = None) -> tuple[int, bytes]:
    """Faz o pedido e devolve (status, corpo). Erro HTTP também volta como status, sem exceção."""
    data = urllib.parse.urlencode(form).encode() if form is not None else None
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except (urllib.error.URLError, TimeoutError) as e:
        raise ApiError("Não deu para falar com a Microsoft. Confira a internet.", 502) from e


def login(path: str, form: dict) -> tuple[int, dict]:
    status, body = send("POST", f"{LOGIN}/{path}", form)
    return status, json.loads(body or b"{}")


def get_json(token: str, path: str) -> dict:
    """GET no Graph. `path` pode ser relativo (/me/drive/...) ou o nextLink completo."""
    status, body = send("GET", path if path.startswith("https://") else API + path, token=token)
    if status == 401:
        raise ApiError("O acesso ao OneDrive expirou. Conecte de novo.", 401)
    if status >= 400:
        raise ApiError(f"O OneDrive respondeu {status}.", 502)
    return json.loads(body)


def get_all(token: str, path: str) -> list[dict]:
    """Junta todas as páginas de uma lista do Graph (segue o @odata.nextLink)."""
    items = []
    while path:
        page = get_json(token, path)
        items += page.get("value", [])
        path = page.get("@odata.nextLink")
    return items


def get_bytes(token: str, path: str) -> bytes | None:
    status, body = send("GET", API + path, token=token)
    return body if status < 400 else None


def quote_path(path: str) -> str:
    return urllib.parse.quote(path)
