import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

/**
 * Wczytuje PRAWDZIWY `_validateOrderPayload` z gas/Code.gs i uruchamia go w node:vm.
 * Plik w repo ma zepsute polskie znaki (UTF-8 odczytane jako cp1252 i zapisane
 * ponownie): naprawiamy je w pamięci (znaki cp1252 -> bajty -> UTF-8).
 */
function buildCp1252Reverse(): Map<string, number> {
  const dec = new TextDecoder("windows-1252");
  const map = new Map<string, number>();
  for (let b = 0; b < 256; b++) map.set(dec.decode(new Uint8Array([b])), b);
  return map;
}

export function repairMojibake(text: string): string {
  const rev = buildCp1252Reverse();
  const bytes: number[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    // plik bywa mieszanką: znaki <256 to bajty wprost (latin1), >255 to specjalne znaki cp1252
    const b = code < 256 ? code : rev.get(ch);
    if (b !== undefined) {
      bytes.push(b);
    } else {
      // znak spoza cp1252 (np. poprawne UTF-8 w niezepsutym fragmencie) — zachowaj jako UTF-8
      bytes.push(...Buffer.from(ch, "utf8"));
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

export interface GasValidation {
  valid: boolean;
  message?: string;
}

let cached: ((body: unknown) => GasValidation) | null = null;

export function loadGasValidator(): (body: unknown) => GasValidation {
  if (cached) return cached;
  const raw = readFileSync(resolve(process.cwd(), "gas/Code.gs"), "utf8");
  const src = repairMojibake(raw);
  const start = src.indexOf("function _validateOrderPayload(");
  const end = src.indexOf("function handleOrderSave(", start);
  if (start < 0 || end < 0) throw new Error("Nie znaleziono _validateOrderPayload w gas/Code.gs");
  const ctx = vm.createContext({});
  vm.runInContext(src.slice(start, end), ctx);
  const fn = (ctx as Record<string, unknown>)._validateOrderPayload as (
    b: unknown
  ) => GasValidation;
  // wynik z vm ma obiekty z innego realmu — normalizujemy
  cached = (body) => JSON.parse(JSON.stringify(fn(JSON.parse(JSON.stringify(body)))));
  return cached;
}
