"""OneDrive de mentira, em memória: pastas, arquivos, álbuns e login. Responde como o Graph."""
import io
import itertools
import json
import re
from urllib.parse import unquote

from PIL import Image

from app.services.onedrive import graph

ROOT_PATH = "Pessoal/Fotos"


def _thumb() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (800, 600), (10, 120, 60)).save(buf, "JPEG")
    return buf.getvalue()


class FakeOneDrive:
    def __init__(self):
        self.ids = itertools.count(1)
        self.items = {"root": {"id": "root", "name": "Fotos", "parent": None, "folder": True}}
        self.bundles = {}  # id -> {"name", "children": [item ids]}
        self.calls = []
        self.parts = {}
        self.login_pending = 0  # quantas vezes o poll responde "ainda não digitou"
        self.thumb = _thumb()
        self.delta_calls = 0

    # Montar o cenário
    def folder(self, name, parent="root"):
        item_id = f"f{next(self.ids)}"
        self.items[item_id] = {"id": item_id, "name": name, "parent": parent, "folder": True}
        return item_id

    def image(self, name, parent, size=1000, taken="2026-12-06T10:30:00Z", mime="image/jpeg"):
        item_id = f"i{next(self.ids)}"
        self.items[item_id] = {"id": item_id, "name": name, "parent": parent, "size": size, "mime": mime,
                               "taken": taken}
        return item_id

    def bundle(self, name, children):
        bundle_id = f"b{next(self.ids)}"
        self.bundles[bundle_id] = {"name": name, "children": list(children)}
        return bundle_id

    def alive(self, item_id):
        return item_id in self.items and not self.items[item_id].get("deleted")

    def children_of(self, folder_id):
        return [i for i in self.items.values() if i["parent"] == folder_id and not i.get("deleted")]

    def path(self, item_id):
        parts = []
        while item_id:
            parts.append(self.items[item_id]["name"])
            item_id = self.items[item_id]["parent"]
        return "/".join(reversed(parts))

    def _by_path(self, path):
        """Id da pasta pelo caminho; só existe o que está dentro de ROOT_PATH."""
        if path == ROOT_PATH:
            return "root"
        if not path.startswith(ROOT_PATH + "/"):
            return None
        item_id = "root"
        for name in path[len(ROOT_PATH) + 1:].split("/"):
            item_id = next((i["id"] for i in self.children_of(item_id) if i["name"] == name), None)
            if item_id is None:
                return None
        return item_id

    def _inside(self, item, root):
        """O item está dentro de root (em qualquer nível)?"""
        parent = item["parent"]
        while parent:
            if parent == root:
                return True
            parent = self.items[parent]["parent"]
        return item["id"] == root

    def _delta_view(self, item):
        if item.get("deleted"):
            return {"id": item["id"], "deleted": {"state": "deleted"}}
        return {**self._view(item), "parentReference": {"id": item["parent"]}}

    # Respostas
    def _view(self, item):
        if item.get("folder"):
            return {"id": item["id"], "name": item["name"], "folder": {"childCount": 0}}
        if item["mime"].startswith("video/"):
            return {"id": item["id"], "name": item["name"], "size": item["size"], "file": {"mimeType": item["mime"]},
                    "video": {"width": 1920, "height": 1080, "duration": 12500}}
        return {"id": item["id"], "name": item["name"], "size": item["size"], "file": {"mimeType": item["mime"]},
                "image": {"width": 4000, "height": 3000},
                "photo": {"takenDateTime": item["taken"], "cameraMake": "samsung", "cameraModel": "Galaxy S24"}}

    def send(self, method, url, data=None, headers=None):
        self.calls.append((method, url))
        body = None
        if data and (headers or {}).get("Content-Type") == "application/json":
            body = json.loads(data)
        if url.endswith("/devicecode"):
            return self._ok({"device_code": "dev", "user_code": "ABCD-1234", "expires_in": 900,
                             "verification_uri": "https://www.microsoft.com/link"})
        if url.endswith("/token"):
            if "device_code" in data.decode() and self.login_pending:
                self.login_pending -= 1
                return 400, b'{"error": "authorization_pending"}'
            return self._ok({"access_token": "at", "refresh_token": "rt", "expires_in": 3600, "scope": data.decode()})
        if url.startswith("https://upload.example/"):
            # Envio em partes: junta até a última, aí cria o arquivo.
            name, parent = url.rsplit("/", 2)[-2:]
            got = self.parts.setdefault(url, b"") + data
            self.parts[url] = got
            if int(headers["Content-Range"].rsplit("/", 1)[1]) > len(got):
                return 202, b"{}"
            return 201, json.dumps(self._view(self._new_file(unquote(name), parent, got))).encode()
        if url.startswith("https://download.example/"):
            item = self.items[url.rsplit("/", 1)[1]]
            return 200, item.get("data") or _thumb()
        path, _, query = url.replace(graph.API, "").partition("?")
        return self.route(method, unquote(path), query, body, data, headers or {})

    @staticmethod
    def _ok(value, status=200):
        return status, json.dumps(value).encode()

    def _new_file(self, name, parent, data):
        item_id = f"i{next(self.ids)}"
        self.items[item_id] = {"id": item_id, "name": name, "parent": parent, "size": len(data),
                               "mime": "image/jpeg", "taken": "2026-12-06T10:30:00Z"}
        return self.items[item_id]

    def _conflict(self, parent, name):
        return any(i["name"].lower() == name.lower() for i in self.children_of(parent))

    def route(self, method, path, query, body, data, headers):  # noqa: C901 - um ramo por endereço
        if path == "/me/drive":
            return self._ok({"owner": {"user": {"displayName": "Dono"}}})
        if m := re.fullmatch(r"/me/drive/root:/(.+?)(:/children)?", path):
            item_id = self._by_path(unquote(m.group(1)))
            if item_id is None:
                return 404, b"{}"
            if m.group(2):
                return self._ok({"value": [self._view(i) for i in self.children_of(item_id)]})
            return self._ok({"id": item_id})
        if m := re.fullmatch(r"/me/drive/items/(\w+)/delta", path):
            # Simples: devolve tudo o que está (ou esteve) dentro da pasta, cada vez; o app aplica sem repetir
            self.delta_calls += 1
            return self._ok({"value": [self._delta_view(i) for i in self.items.values() if self._inside(i, m.group(1))],
                             "@odata.deltaLink": f"{graph.API}/me/drive/items/{m.group(1)}/delta?token={self.delta_calls}"})
        if method == "PUT" and (m := re.fullmatch(r"/me/drive/items/(\w+)/content", path)):
            item = self.items[m.group(1)]
            item["data"], item["size"] = data, len(data)
            return self._ok(self._view(item))
        if m := re.fullmatch(r"/me/drive/items/(\w+):/(.+):/content", path):
            parent, name = m.groups()
            if self._conflict(parent, name):
                return 409, b"{}"
            return self._ok(self._view(self._new_file(name, parent, data)), 201)
        if m := re.fullmatch(r"/me/drive/items/(\w+):/(.+):/createUploadSession", path):
            parent, name = m.groups()
            return self._ok({"uploadUrl": f"https://upload.example/{name}/{parent}"})
        if m := re.fullmatch(r"/me/drive/(?:bundles|items)/(b\d+)/children", path):
            bundle = self.bundles[m.group(1)]
            if method == "GET":
                # No álbum o id da foto é outro (como no OneDrive real).
                return self._ok({"value": [{"id": "x" + c, **{k: v for k, v in self._view(self.items[c]).items()
                                                               if k in ("name", "size")}}
                                           for c in bundle["children"]]})
            bundle["children"].append(body["id"])
            return self._ok({}, 201)
        if m := re.fullmatch(r"/me/drive/items/(\w+)/children", path):
            folder_id = m.group(1)
            if method == "GET":
                return self._ok({"value": [self._view(i) for i in self.children_of(folder_id)]})
            if self._conflict(folder_id, body["name"]):
                return 409, b"{}"
            return self._ok({"id": self.folder(body["name"], folder_id)}, 201)
        if m := re.fullmatch(r"/me/drive/items/(\w+)/thumbnails/0/(\w+)/content", path):
            return (200, self.thumb) if self.alive(m.group(1)) else (404, b"")
        if m := re.fullmatch(r"/me/drive/items/(\w+)/restore", path):
            self.items[m.group(1)].pop("deleted", None)
            if parent := (body or {}).get("parentReference", {}).get("id"):
                self.items[m.group(1)]["parent"] = parent
            return self._ok(self._view(self.items[m.group(1)]))
        if m := re.fullmatch(r"/me/drive/items/(\w+)", path):
            item_id = m.group(1)
            if not self.alive(item_id):
                return 404, b"{}"
            item = self.items[item_id]
            if method == "GET":
                return self._ok({"id": item_id, "@microsoft.graph.downloadUrl": f"https://download.example/{item_id}"})
            if method == "DELETE":
                item["deleted"] = True
                for b in self.bundles.values():
                    b["children"] = [c for c in b["children"] if c != item_id]
                return 204, b""
            if method == "PATCH":
                parent = (body.get("parentReference") or {}).get("id", item["parent"])
                name = body.get("name", item["name"])
                if (parent, name) != (item["parent"], item["name"]) and self._conflict(parent, name):
                    return 409, b"{}"
                item["parent"], item["name"] = parent, name
                return self._ok(self._view(item))
        if path == "/me/drive/bundles":
            if method == "GET":
                return self._ok({"value": [{"id": k, "name": b["name"]} for k, b in self.bundles.items()]})
            return self._ok({"id": self.bundle(body["name"], [c["id"] for c in body["children"]])}, 201)
        if m := re.fullmatch(r"/me/drive/bundles/(b\d+)/children/x(\w+)", path):
            self.bundles[m.group(1)]["children"].remove(m.group(2))
            return 204, b""
        raise AssertionError(f"endereço não fingido: {method} {path}")

    def album_names(self, item_id):
        return sorted(b["name"] for b in self.bundles.values() if item_id in b["children"])
