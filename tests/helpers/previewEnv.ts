import { vi } from "vitest";

/** Pamięć przeglądarki w testach (środowisko node): licznik zapisów pilnuje, że podgląd nic nie zapisuje. */
export const storageState = { store: {} as Record<string, string>, writes: 0 };

export function stubStorage(): void {
  storageState.store = {};
  storageState.writes = 0;
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => storageState.store[k] ?? null,
    setItem: (k: string, v: string) => {
      storageState.writes++;
      storageState.store[k] = String(v);
    },
    removeItem: (k: string) => {
      storageState.writes++;
      delete storageState.store[k];
    },
    clear: () => {
      storageState.writes++;
      storageState.store = {};
    },
  });
}

/** Ceny zapisane na tym komputerze (to, co czyta kalkulator). */
export function setStoredPrices(map: Record<string, number>): void {
  storageState.store["razdwa_prices"] = JSON.stringify(map);
}
