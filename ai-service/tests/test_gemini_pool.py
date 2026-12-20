import pytest

from app.services.gemini_pool import (
    AllKeysExhausted,
    GeminiPool,
    classify_error,
    quota_cooldown_seconds,
)


class FakeError(Exception):
    def __init__(self, message, code=None):
        super().__init__(message)
        self.code = code


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class FakeModels:
    def __init__(self, key, behaviors, log):
        self.key, self.behaviors, self.log = key, behaviors, log

    def _run(self, method, model):
        self.log.append((self.key, method, model))
        behavior = self.behaviors.get((self.key, model)) or self.behaviors.get(self.key)
        if behavior:
            raise behavior
        return f"{method}:{self.key}"

    def generate_content(self, model=None, **_):
        return self._run("generate_content", model)

    def embed_content(self, model=None, **_):
        return self._run("embed_content", model)

    def generate_content_stream(self, model=None, **_):
        self.log.append((self.key, "stream", model))
        behavior = self.behaviors.get(self.key)
        if behavior == "fail_midway":
            yield "a"
            raise FakeError("boom", 500)
        if behavior:
            raise behavior
        yield "x"
        yield "y"


class FakeClient:
    def __init__(self, key, behaviors, log):
        self.models = FakeModels(key, behaviors, log)


def make_pool(keys, behaviors=None):
    behaviors = behaviors if behaviors is not None else {}
    log, clock = [], Clock()
    pool = GeminiPool(keys, client_factory=lambda k: FakeClient(k, behaviors, log), clock=clock)
    return pool, behaviors, log, clock


QUOTA = FakeError("429 RESOURCE_EXHAUSTED. Please retry in 30.5s.", 429)
LLM = "gemini-3.5-flash-lite"
EMB = "gemini-embedding-001"


def test_round_robin_spreads_load():
    pool, _, log, _ = make_pool(["a", "b", "c"])
    for _ in range(6):
        pool.models.generate_content(model=LLM)
    assert [k for k, _, _ in log] == ["a", "b", "c", "a", "b", "c"]


def test_failover_on_quota_then_key_is_skipped():
    pool, beh, log, _ = make_pool(["a", "b"], {"a": QUOTA})
    assert pool.models.generate_content(model=LLM) == "generate_content:b"
    log.clear()
    for _ in range(3):
        pool.models.generate_content(model=LLM)
    assert {k for k, _, _ in log} == {"b"}  # "a" đang bị chặn, không bị gọi lại


def test_quota_on_llm_does_not_block_embedding_on_same_key():
    pool, beh, log, _ = make_pool(["a", "b"], {("a", LLM): QUOTA})
    pool.models.generate_content(model=LLM)
    log.clear()
    results = {pool.models.embed_content(model=EMB) for _ in range(4)}
    assert results == {"embed_content:a", "embed_content:b"}


def test_key_recovers_after_cooldown():
    pool, beh, log, clock = make_pool(["a", "b"], {"a": QUOTA})
    pool.models.generate_content(model=LLM)
    beh.pop("a")
    clock.now += 40  # retry-in 30.5s + 1s
    log.clear()
    for _ in range(4):
        pool.models.generate_content(model=LLM)
    assert {k for k, _, _ in log} == {"a", "b"}


def test_all_keys_exhausted_raises_with_marker():
    pool, _, _, _ = make_pool(["a", "b"], {"a": QUOTA, "b": QUOTA})
    with pytest.raises(AllKeysExhausted) as info:
        pool.models.generate_content(model=LLM)
    assert "RESOURCE_EXHAUSTED" in str(info.value)
    with pytest.raises(AllKeysExhausted):  # lần sau bị chặn ngay, không gọi API
        pool.models.generate_content(model=LLM)


def test_fatal_error_is_raised_and_key_not_blocked():
    bad = FakeError("400 INVALID_ARGUMENT prompt too long", 400)
    pool, beh, log, _ = make_pool(["a", "b"], {"a": bad})
    with pytest.raises(FakeError):
        pool.models.generate_content(model=LLM)
    assert pool.status()[0]["blockedModels"] == {}


def test_transient_error_tries_next_without_blocking():
    pool, _, _, _ = make_pool(["a", "b"], {"a": FakeError("503 UNAVAILABLE", 503)})
    assert pool.models.generate_content(model=LLM) == "generate_content:b"
    assert pool.status()[0]["blockedModels"] == {}


def test_invalid_key_is_disabled():
    pool, _, log, _ = make_pool(["a", "b"], {"a": FakeError("API_KEY_INVALID", 400)})
    pool.models.generate_content(model=LLM)
    log.clear()
    for _ in range(3):
        pool.models.generate_content(model=LLM)
    assert {k for k, _, _ in log} == {"b"}
    assert pool.status()[0]["disabledSeconds"] > 0


def test_stream_failover_before_first_chunk():
    pool, _, _, _ = make_pool(["a", "b"], {"a": QUOTA})
    assert list(pool.models.generate_content_stream(model=LLM)) == ["x", "y"]


def test_stream_error_midway_is_not_retried():
    pool, _, _, _ = make_pool(["a", "b"], {"a": "fail_midway"})
    gen = pool.models.generate_content_stream(model=LLM)
    assert next(gen) == "a"
    with pytest.raises(FakeError):
        next(gen)


def test_duplicate_and_blank_keys_are_ignored():
    pool, _, _, _ = make_pool(["a", " a ", "", "b"])
    assert pool.key_count == 2


def test_status_masks_keys():
    pool, _, _, _ = make_pool(["AIzaSyABCDEFGH1234"])
    assert pool.status()[0]["key"] == "…1234"


def test_helpers():
    assert classify_error(FakeError("x", 429)) == "quota"
    assert classify_error(FakeError("RESOURCE_EXHAUSTED")) == "quota"
    assert classify_error(FakeError("x", 403)) == "invalid_key"
    assert classify_error(FakeError("x", 503)) == "transient"
    assert classify_error(FakeError("x", 400)) == "fatal"
    assert quota_cooldown_seconds(FakeError("retry in 12s")) == 13.0
    assert quota_cooldown_seconds(FakeError("GenerateRequestsPerDayPerProjectPerModel")) == 3600.0
    assert quota_cooldown_seconds(FakeError("RESOURCE_EXHAUSTED")) == 65.0
