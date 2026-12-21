"""Chamadas HTTP à Microsoft (login e Microsoft Graph), sem SDK. Os testes trocam `send` por um falso."""
import json
import urllib.error
import urllib.parse
import urllib.request

from app.core.errors import ApiError

LOGIN = "https://login.microsoftonline.com/consumers/oauth2/v2.0"
API = "https://graph.microsoft.com/v1.0"
ERRORS = {
    403: "O OneDrive não deixou fazer isso.",
    404: "Não achei isso no OneDrive. Importe de novo para atualizar.",
    409: "Já existe um item com esse nome no OneDrive.",
}


def send(method: str, url: str, data: bytes | None = None, headers: dict | None = None) -> tuple[int, bytes]:
    """Faz o pedido e devolve (status, corpo). Erro HTTP também volta como status, sem exceção."""
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except (urllib.error.URLError, TimeoutError) as e:
        raise ApiError("Não deu para falar com a Microsoft. Confira a internet.", 502) from e


def login(path: str, form: dict) -> tuple[int, dict]:
    status, body = send("POST", f"{LOGIN}/{path}", urllib.parse.urlencode(form).encode(),
                        {"Content-Type": "application/x-www-form-urlencoded"})
    return status, json.loads(body or b"{}")


def call(token: str, method: str, path: str, body: dict | None = None,
         raw: bytes | None = None, content_type: str | None = None) -> dict:
    """Pedido ao Graph. `path` relativo (/me/drive/...) ou link completo. Erro vira ApiError em português."""
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    data = raw
    if body is not None:
        data, content_type = json.dumps(body).encode(), "application/json"
    if content_type:
        headers["Content-Type"] = content_type
    url = path if path.startswith("https://") else API + path
    status, resp = send(method, url, data, headers)
    if status == 401:
        raise ApiError("O acesso ao OneDrive expirou. Conecte de novo.", 401)
    if status >= 400:
        raise ApiError(ERRORS.get(status, f"O OneDrive respondeu {status}."), 409 if status == 409 else 502)
    return json.loads(resp) if resp else {}


def get_json(token: str, path: str) -> dict:
    return call(token, "GET", path)


def get_all(token: str, path: str) -> list[dict]:
    """Junta todas as páginas de uma lista do Graph (segue o @odata.nextLink)."""
    items = []
    while path:
        page = get_json(token, path)
        items += page.get("value", [])
        path = page.get("@odata.nextLink")
    return items


def get_bytes(token: str, path: str) -> bytes | None:
    status, body = send("GET", API + path, None, {"Authorization": f"Bearer {token}"})
    return body if status < 400 else None


def json_loads(body: bytes) -> dict:
    return json.loads(body) if body else {}


def quote_path(path: str) -> str:
    return urllib.parse.quote(path)
