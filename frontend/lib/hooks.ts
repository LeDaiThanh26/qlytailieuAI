"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// Bus sự kiện đơn giản để các màn hình tự tải lại sau khi có thay đổi dữ liệu.
export type Topic = "documents" | "trash" | "folders" | "categories" | "shares" | "notifications" | "conversations" | "reviews" | "users" | "comments";
const listeners = new Map<Topic, Set<() => void>>();

export function emit(...topics: Topic[]) {
  for (const t of topics) listeners.get(t)?.forEach((fn) => fn());
}
function subscribe(topic: Topic, fn: () => void) {
  if (!listeners.has(topic)) listeners.set(topic, new Set());
  listeners.get(topic)!.add(fn);
  return () => {
    listeners.get(topic)!.delete(fn);
  };
}

interface AsyncState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => void;
  setData: (d: T) => void;
}

/** Gọi API bất đồng bộ; tự tải lại khi deps đổi hoặc khi có emit() trên các topic. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], topics: Topic[] = [], opts: { pollMs?: number; enabled?: boolean } = {}): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  useLayoutEffect(() => {
    fnRef.current = fn;
  });
  const enabled = opts.enabled ?? true;

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    fnRef
      .current()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(undefined);
      })
      .catch((e: Error) => {
        if (alive) setError(e);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce, enabled]);

  const topicKey = topics.join(",");
  useEffect(() => {
    const unsubs = topicKey ? topicKey.split(",").map((t) => subscribe(t as Topic, reload)) : [];
    return () => unsubs.forEach((u) => u());
  }, [topicKey, reload]);

  useEffect(() => {
    if (!opts.pollMs || !enabled) return;
    const h = setInterval(reload, opts.pollMs);
    return () => clearInterval(h);
  }, [opts.pollMs, enabled, reload]);

  return { data, error, loading, reload, setData };
}
