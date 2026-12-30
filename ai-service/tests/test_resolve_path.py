import os
import sys

os.environ.setdefault("GEMINI_API_KEY", "")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

import app.extractors.document_parser as dp  # noqa: E402


@pytest.fixture
def dirs(tmp_path, monkeypatch):
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    (uploads / "a.txt").write_text("trong thu muc uploads")
    outside = tmp_path / "secret.txt"
    outside.write_text("ngoai thu muc uploads")
    monkeypatch.setattr(dp, "UPLOAD_DIR", str(uploads))
    return uploads, outside


def test_default_keeps_old_behaviour(dirs, monkeypatch):
    uploads, outside = dirs
    monkeypatch.delenv("RESTRICT_FILE_PATHS", raising=False)
    assert dp.DocumentParser.resolve_path(str(outside)) == str(outside)


def test_restricted_blocks_files_outside_upload_dir(dirs, monkeypatch):
    uploads, outside = dirs
    monkeypatch.setenv("RESTRICT_FILE_PATHS", "1")
    with pytest.raises(FileNotFoundError):
        dp.DocumentParser.resolve_path(str(outside))


def test_restricted_blocks_traversal(dirs, monkeypatch):
    uploads, outside = dirs
    monkeypatch.setenv("RESTRICT_FILE_PATHS", "1")
    with pytest.raises(FileNotFoundError):
        dp.DocumentParser.resolve_path(str(uploads / ".." / "secret.txt"))


def test_restricted_still_allows_uploaded_files_and_backend_paths(dirs, monkeypatch):
    uploads, outside = dirs
    monkeypatch.setenv("RESTRICT_FILE_PATHS", "1")
    assert dp.DocumentParser.resolve_path(str(uploads / "a.txt")) == str(uploads / "a.txt")
    assert dp.DocumentParser.resolve_path("D:\\workspace\\uploads\\a.txt") == os.path.join(str(uploads), "a.txt")
