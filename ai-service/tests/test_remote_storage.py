import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

import pytest

from app import config
from app.extractors.document_parser import DocumentParser
from app.services import remote_storage


@pytest.fixture
def cloud(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "STORAGE_TYPE", "cloudinary")
    monkeypatch.setattr(config, "CLOUDINARY_CLOUD_NAME", "democloud")
    monkeypatch.setattr(config, "CLOUDINARY_API_KEY", "123456")
    monkeypatch.setattr(config, "CLOUDINARY_API_SECRET", "s3cr3tvalue")
    monkeypatch.setattr(config, "CLOUDINARY_FOLDER", "docai")
    monkeypatch.setattr("tempfile.gettempdir", lambda: str(tmp_path))


def test_sign_matches_official_sdk_vector():
    params = {"public_id": "docai/abc-123.pdf", "timestamp": "1700000000", "type": "authenticated"}
    # Giá trị lấy từ cloudinary.utils.api_sign_request của SDK chính thức
    assert remote_storage.sign(params, "s3cr3tvalue") == "72fdc89cc77c726686db51fb73e9dcfe9bccaa3d"


def test_download_url_matches_official_sdk(cloud):
    url = remote_storage.download_url("abc-123.pdf", timestamp=1700000000)
    assert url == (
        "https://api.cloudinary.com/v1_1/democloud/raw/download?timestamp=1700000000"
        "&public_id=docai%2Fabc-123.pdf&type=authenticated"
        "&signature=72fdc89cc77c726686db51fb73e9dcfe9bccaa3d&api_key=123456"
    )


def test_disabled_by_default(monkeypatch):
    monkeypatch.setattr(config, "STORAGE_TYPE", "local")
    assert remote_storage.enabled() is False


def test_fetch_downloads_once_then_uses_cache(cloud, monkeypatch):
    hits = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            q = parse_qs(urlparse(self.path).query)
            hits.append(q["public_id"][0])
            if q["public_id"][0].endswith("missing.pdf"):
                self.send_response(404)
                self.end_headers()
                return
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"noi dung file")

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(remote_storage, "API_BASE", f"http://127.0.0.1:{server.server_port}/v1_1")
    try:
        path = remote_storage.fetch("a.pdf")
        assert open(path, "rb").read() == "noi dung file".encode()
        assert remote_storage.fetch("a.pdf") == path
        assert hits == ["docai/a.pdf"]
        with pytest.raises(FileNotFoundError):
            remote_storage.fetch("missing.pdf")
    finally:
        server.shutdown()


def test_resolve_path_falls_back_to_cloudinary(cloud, monkeypatch, tmp_path):
    monkeypatch.setattr("app.extractors.document_parser.UPLOAD_DIR", str(tmp_path / "none"))
    called = []
    monkeypatch.setattr(remote_storage, "fetch", lambda name: called.append(name) or "/tmp/x/" + name)
    assert DocumentParser.resolve_path("zzz-not-local.docx") == "/tmp/x/zzz-not-local.docx"
    assert called == ["zzz-not-local.docx"]
