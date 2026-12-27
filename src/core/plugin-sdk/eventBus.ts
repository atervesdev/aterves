export interface PluginEventBus {
  on: (event: string, handler: (payload?: unknown) => void) => () => void;
  emit: (event: string, payload?: unknown) => void;
}

export function createPluginEventBus(): PluginEventBus {
  const listeners = new Map<string, Set<(payload?: unknown) => void>>();

  return {
    emit: (event, payload) => {
      const set = listeners.get(event);
      if (!set) return;
      for (const handler of set) {
        try {
          handler(payload);
        } catch (err) {
          console.error(`[sdk:event:${event}] handler failed:`, err);
        }
      }
    },
    on: (event, handler) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(handler);
      return () => {
        set?.delete(handler);
        if (set && set.size === 0) {
          listeners.delete(event);
        }
      };
    },
  };
}

const sharedHostEventBus: PluginEventBus = createPluginEventBus();

export function getHostEventBus(): PluginEventBus {
  return sharedHostEventBus;
}
