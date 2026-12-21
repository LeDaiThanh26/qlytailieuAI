import numpy as np
import pytest
from qdrant_client import QdrantClient

from app.schemas import AiChunkCandidate
from app.services import vector_store as vs
from app.services.searcher import SemanticSearcher
from app.services.vector_store import LocalVectorStore, QdrantVectorStore, point_id


def unit(*v):
    a = np.array(v, dtype=np.float32)
    return a / np.linalg.norm(a)


@pytest.fixture
def qstore():
    return QdrantVectorStore(collection="t", client=QdrantClient(":memory:"))


def test_point_id_is_stable_uuid():
    assert point_id("1_abc") == point_id("1_abc")
    assert point_id("1_abc") != point_id("2_abc")


def test_qdrant_store_init_with_url_does_not_fail():
    store = QdrantVectorStore(url="http://localhost:6333", collection="t")
    assert store.backend == "qdrant"


def test_empty_store_returns_nothing(qstore):
    assert qstore.existing_keys(["1_a"]) == set()
    assert qstore.similarities(unit(1, 0, 0), ["1_a"]) == {}
    assert qstore.count() == 0


def test_upsert_exists_and_cosine(qstore):
    qstore.upsert([("1_a", 1, 10, unit(1, 0, 0)), ("2_b", 2, 10, unit(1, 1, 0)), ("3_c", 3, 11, unit(0, 0, 1))])
    assert qstore.count() == 3
    assert qstore.existing_keys(["1_a", "9_z"]) == {"1_a"}
    sims = qstore.similarities(unit(1, 0, 0), ["1_a", "2_b", "3_c"])
    assert sims["1_a"] == pytest.approx(1.0, abs=1e-4)
    assert sims["2_b"] == pytest.approx(0.7071, abs=1e-3)
    assert sims["3_c"] == pytest.approx(0.0, abs=1e-4)


def test_similarities_only_for_requested_keys(qstore):
    qstore.upsert([("1_a", 1, 10, unit(1, 0, 0)), ("2_b", 2, 99, unit(1, 0, 0))])
    assert set(qstore.similarities(unit(1, 0, 0), ["1_a"])) == {"1_a"}


def test_changed_content_replaces_old_vector(qstore):
    qstore.upsert([("1_old", 1, 10, unit(1, 0, 0))])
    qstore.upsert([("1_new", 1, 10, unit(0, 1, 0))])
    assert qstore.count() == 1
    assert qstore.existing_keys(["1_old", "1_new"]) == {"1_new"}


def test_dimension_mismatch_raises():
    client = QdrantClient(":memory:")
    QdrantVectorStore(collection="t", client=client).upsert([("1_a", 1, 1, unit(1, 0, 0))])
    other = QdrantVectorStore(collection="t", client=client)
    with pytest.raises(RuntimeError):
        other.upsert([("2_a", 2, 1, unit(1, 0))])


def test_local_store_roundtrip(tmp_path):
    path = str(tmp_path / "c.pkl")
    s = LocalVectorStore(path)
    s.upsert([("1_a", 1, 1, unit(1, 0))])
    s2 = LocalVectorStore(path)
    assert s2.existing_keys(["1_a", "2_b"]) == {"1_a"}
    assert s2.similarities(unit(1, 0), ["1_a"])["1_a"] == pytest.approx(1.0)


def test_migrate_pickle_to_qdrant(tmp_path, qstore):
    path = str(tmp_path / "c.pkl")
    LocalVectorStore(path).upsert([("5_x", 5, 1, unit(1, 0, 0)), ("6_y", 6, 1, unit(0, 1, 0))])
    assert vs.migrate_pickle_to_store(path, qstore) == 2
    assert qstore.existing_keys(["5_x", "6_y"]) == {"5_x", "6_y"}
    assert (tmp_path / "c.pkl.migrated").exists() and not (tmp_path / "c.pkl").exists()


# ---- tích hợp với SemanticSearcher (Gemini giả) ----
class _Emb:
    def __init__(self, values):
        self.values = values


class FakeModels:
    def __init__(self):
        self.embed_calls = 0

    @staticmethod
    def _vec(text):
        return [1.0, 0.0] if "thử việc" in text.lower() else [0.0, 1.0]

    def embed_content(self, model, contents):
        self.embed_calls += 1
        items = contents if isinstance(contents, list) else [contents]
        return type("R", (), {"embeddings": [_Emb(self._vec(t)) for t in items]})()


class FakeClient:
    def __init__(self):
        self.models = FakeModels()


def make_searcher(store):
    s = SemanticSearcher.__new__(SemanticSearcher)
    s.gemini_client = FakeClient()
    s._query_expansion_cache = {}
    s._embed_cooldown_until = 0.0
    s._cache_path = "/nonexistent/c.pkl"
    s.vector_store = store
    s._migrated = True
    return s


def chunks():
    return [
        AiChunkCandidate(chunkId=1, documentId=1, documentTitle="Luat", content="Thời gian thử việc tối đa 60 ngày"),
        AiChunkCandidate(chunkId=2, documentId=2, documentTitle="Mua sam", content="Quy trình mua sắm thiết bị"),
    ]


def test_search_embeds_once_then_reuses_qdrant(qstore):
    s = make_searcher(qstore)
    r1 = s.search("thử việc", chunks(), expand_with_llm=False)
    assert r1 and r1[0].chunkId == 1
    calls_after_first = s.gemini_client.models.embed_calls
    assert qstore.count() == 2
    r2 = s.search("thử việc", chunks(), expand_with_llm=False)
    # lần 2: chỉ embed lại câu truy vấn (1 lần), không embed lại chunk
    assert s.gemini_client.models.embed_calls == calls_after_first + 1
    assert [x.chunkId for x in r2] == [x.chunkId for x in r1]


def test_search_degrades_to_lexical_when_store_fails(qstore):
    s = make_searcher(qstore)

    def boom(*a, **k):
        raise ConnectionError("qdrant down")

    qstore.existing_keys = boom
    r = s.search("thử việc", chunks(), expand_with_llm=False)
    assert r and r[0].chunkId == 1  # vẫn tìm được bằng lexical


def test_delete_by_document_removes_only_target_doc(qstore):
    qstore.upsert([
        ("1_a", 1, 10, unit(1, 0, 0)),
        ("2_b", 2, 10, unit(0, 1, 0)),
        ("3_c", 3, 20, unit(0, 0, 1)),
    ])
    assert qstore.count() == 3
    qstore.delete_by_document(10)
    assert qstore.count() == 1
    assert qstore.existing_keys(["1_a", "2_b", "3_c"]) == {"3_c"}


def test_bm25_and_hybrid_rrf_ranks_relevant_chunk():
    qstore = QdrantVectorStore(collection="t_rrf", client=QdrantClient(":memory:"))
    s = make_searcher(qstore)
    docs = [
        AiChunkCandidate(chunkId=1, documentId=1, documentTitle="A", content="Quy định thời gian thử việc tối đa 60 ngày"),
        AiChunkCandidate(chunkId=2, documentId=2, documentTitle="B", content="Hướng dẫn mua sắm thiết bị văn phòng"),
        AiChunkCandidate(chunkId=3, documentId=3, documentTitle="C", content="Biểu mẫu báo cáo tài chính quý"),
    ]
    bm25 = s._compute_bm25_scores(["thu", "viec"], ["thu", "viec"], [], docs)
    assert bm25[0] > bm25[1] and bm25[0] > bm25[2]
    res = s.search("thử việc", docs, expand_with_llm=False)
    assert res and res[0].chunkId == 1
