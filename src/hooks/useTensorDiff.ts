import { useCallback, useState } from "react";
import { getTensorDiff } from "../api";
import type { TensorDiffDto } from "../types";

export interface TensorDiff {
  diff: TensorDiffDto | null;
  fromVersion: number | null;
  toVersion: number | null;
  tensorIdFilter: string | null;
  loading: boolean;
  error: string | null;
  setFromVersion: (v: number) => void;
  setToVersion: (v: number) => void;
  setTensorIdFilter: (id: string | null) => void;
  run: () => Promise<void>;
  clear: () => void;
}

export function useTensorDiff(): TensorDiff {
  const [diff, setDiff] = useState<TensorDiffDto | null>(null);
  const [fromVersion, setFromVersion] = useState<number | null>(null);
  const [toVersion, setToVersion] = useState<number | null>(null);
  const [tensorIdFilter, setTensorIdFilter] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    if (fromVersion == null || toVersion == null) {
      setError("pick both versions before comparing");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await getTensorDiff(fromVersion, toVersion, tensorIdFilter);
      setDiff(next);
    } catch (err) {
      setDiff(null);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [fromVersion, toVersion, tensorIdFilter]);

  const clear = useCallback(() => {
    setDiff(null);
    setError(null);
  }, []);

  return {
    diff,
    fromVersion,
    toVersion,
    tensorIdFilter,
    loading,
    error,
    setFromVersion,
    setToVersion,
    setTensorIdFilter,
    run,
    clear
  };
}
