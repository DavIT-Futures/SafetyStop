import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Tiny change notifier: every write bumps the version, and screens re-run
 * their queries when it changes.
 */
let version = 0;
const listeners = new Set<() => void>();

export function notifyDataChanged(): void {
  version++;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDataVersion(): number {
  return useSyncExternalStore(subscribe, () => version);
}

/** Runs an async query and re-runs it whenever data changes. */
export function useQuery<T>(query: () => Promise<T>, deps: unknown[] = []): { data: T | undefined; loading: boolean; error: Error | null } {
  const v = useDataVersion();
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: Error | null }>({
    data: undefined,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let alive = true;
    query()
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((error: Error) => alive && setState((s) => ({ ...s, loading: false, error })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, ...deps]);

  return state;
}
