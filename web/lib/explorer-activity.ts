import type { SerializedActivity } from "./chain";

export const activityUrl = (network: string) => `/api/pool-activity?net=${encodeURIComponent(network)}`;

type Snapshot = { data: SerializedActivity | null; failed: boolean };
const empty: Snapshot = { data: null, failed: false };
const isRecent = (data: SerializedActivity) => Date.now() - Date.parse(data.fetchedAt) < 15_000;

async function readActivity(network: string, fresh: boolean) {
  const response = await fetch(activityUrl(network) + (fresh ? "&fresh=1" : ""), {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("Activity unavailable");
  const data: SerializedActivity = await response.json();
  if (data.network !== network) throw new Error("Unexpected activity network");
  return data;
}

function createActivityStore(network: string) {
  let snapshot = empty;
  let pending: Promise<SerializedActivity> | undefined;
  const listeners = new Set<() => void>();

  function update(next: Snapshot) {
    snapshot = next;
    for (const listener of listeners) listener();
  }

  async function load(fresh = false) {
    if (pending) return pending;
    if (!fresh && snapshot.data && isRecent(snapshot.data)) return snapshot.data;
    if (snapshot.failed) update(empty);
    pending = (async () => {
      try {
        if (!fresh && !snapshot.data) {
          const data = await readActivity(network, false);
          update({ data, failed: false });
          if (isRecent(data)) return data;
        }
        const data = await readActivity(network, true);
        update({ data, failed: false });
        return data;
      } catch (error) {
        if (!snapshot.data) update({ data: null, failed: true });
        throw error;
      } finally {
        pending = undefined;
      }
    })();
    return pending;
  }

  return {
    load,
    getSnapshot: () => snapshot,
    getServerSnapshot: () => empty,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const stores = new Map<string, ReturnType<typeof createActivityStore>>();

export function activityStore(network: string) {
  let store = stores.get(network);
  if (!store) {
    store = createActivityStore(network);
    stores.set(network, store);
  }
  return store;
}
