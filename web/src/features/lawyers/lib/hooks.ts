"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTaxonomy } from "./api";
import type { Taxonomy } from "./types";

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    fnRef.current()
      .then((result) => {
        if (alive) {
          setData(result);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (alive) {
          setError(errorMessage(err));
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  return { data, loading, error, reload, setData, setError };
}

// Taxonomy is static during a session, so share one request between components.
let taxonomyCache: Taxonomy | null = null;
let taxonomyPromise: Promise<Taxonomy> | null = null;

export function loadTaxonomy(): Promise<Taxonomy> {
  if (taxonomyCache) return Promise.resolve(taxonomyCache);
  if (!taxonomyPromise) {
    taxonomyPromise = getTaxonomy()
      .then((taxonomy) => {
        taxonomyCache = taxonomy;
        return taxonomy;
      })
      .catch((err) => {
        taxonomyPromise = null;
        throw err;
      });
  }
  return taxonomyPromise;
}

export function clearTaxonomyCache(): void {
  taxonomyCache = null;
  taxonomyPromise = null;
}

export function useTaxonomy() {
  const { data, loading, error, reload } = useAsync<Taxonomy>(() => loadTaxonomy(), []);
  return { taxonomy: data, loading, error, reload };
}
