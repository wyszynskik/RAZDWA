import { formatAreaM2 } from "../core/areaFormat";
import { z } from "zod";
import { CartItem, CustomerData } from "../core/types";
import type { VariantDefinition } from "./priceService";
import { normalizePhoneDigits } from "../core/customerValidation";
import { GAS_URL, APP_ENV } from "../core/env";
import { getAdminToken } from "../core/adminSession";
import { parseRevision } from "./catalogRevision";
import { safeKeySchema, variantSchema } from "../core/variantSchema";

export const ORDER_EXPORT_CONFIG_KEY = "razdwa_order_export_config";

export interface OrderExportConfig {
  appsScriptUrl: string;
  timeoutMs: number;
  enabled: boolean;
  dryRun?: boolean;
}

const CURRENT_APPS_SCRIPT_URL = GAS_URL;

export function isValidGasUrl(url: unknown): boolean {
  const s = String(url ?? "").trim();
  return s.startsWith("https://script.google.com/") && s.endsWith("/exec");
}

export interface OrderExportPayload {
  source: "razdwa-web";
  createdAt: string;
  requestId?: string;
  customer: CustomerData & { notes?: string };
  summary: {
    itemsCount: number;
    total: number;
    hasExpress: boolean;
    adjustmentPercent?: number;
  };
  items: Array<{
    category: string;
    name: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    totalPrice: number;
    isExpress: boolean;
    optionsHint: string;
    payload: unknown;
  }>;
}

export interface OrderExportResult {
  ok: boolean;
  status?: number;
  message?: string;
  data?: unknown;
  verified?: boolean;
  /**
   * true wyłącznie w fallbacku no-cors: request wysłany, ale odpowiedź jest
   * opaque i NIE wiemy czy GAS faktycznie zapisał zamówienie. UI ma traktować
   * to jako "pending" — nie czyścić koszyka, pokazać osobny komunikat
   * z prośbą o weryfikację w arkuszu.
   */
  unverified?: boolean;
  orderId?: string | number;
  /**
   * true gdy GAS potwierdził odbiór requestu ale zapis jest jeszcze w toku
   * (stan 'pending' w PropertiesService). UI powinno poczekać ~30 s i ponowić
   * z tym samym requestId.
   */
  retryable?: boolean;
  errorType?: "timeout" | "network" | "no_cors_sent" | "gas_error" | "unknown";
  noToken?: boolean;
}

interface AppsScriptCompactRowPayload {
  Data: string;
  Godzina: string;
  Firma: string;
  "Kto dodał": string;
  Imię: string;
  Nazwisko: string;
  NIP: string;
  Telefon: string;
  Email: string;
  Materiał: string;
  "jedno/dwustronne": string;
  Produkt: string;
  "Ilosc sztuk": string;
  "Cena za sztukę": string;
  Uwagi: string;
  "Suma (PLN)": number;
  Priorytet: string;
  Ekspres: "TAK" | "NIE";
  RequestID: string;
  "Rabat/Doliczenie %": number;
}

type AppsScriptResponseBody = {
  ok?: boolean;
  message?: string;
  [key: string]: unknown;
};

if (!CURRENT_APPS_SCRIPT_URL) {
  console.error(
    "[orderExport] GOOGLE_APPS_SCRIPT_URL nie jest skonfigurowany — eksport zamówień wyłączony."
  );
}

const DEFAULT_CONFIG: OrderExportConfig = {
  appsScriptUrl: CURRENT_APPS_SCRIPT_URL,
  timeoutMs: 15000,
  enabled: !!CURRENT_APPS_SCRIPT_URL,
  dryRun: false,
};

function splitCustomerName(fullName: string): { firstName: string; lastName: string } {
  const normalized = String(fullName ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!normalized) return { firstName: "", lastName: "" };

  const [firstName, ...rest] = normalized.split(" ");
  return {
    firstName: firstName ?? "",
    lastName: rest.join(" "),
  };
}

function stripQuantityPrefix(hint: string, unit = ""): string {
  // Usuwa np. "100 szt, " / "10.5 m2, " / "0,235 m², " / "50 str., " z początku.
  // Lookahead: jednostka nie może być początkiem dłuższego słowa ("470 mm" to nie "m").
  // Jednostka pozycji (np. „kpl” w kategorii z własną jednostką, D-252) też jest zdejmowana.
  const own = /^[a-ząćęłńóśźż]{1,12}$/i.test(unit.trim()) ? `|${unit.trim()}\\.?` : "";
  const pattern = new RegExp(
    String.raw`^\d[\d\s,.]*\s*(?:szt\.?|str\.?|mb|m(?:2|²)?` +
      own +
      String.raw`)(?![a-z0-9²ąćęłńóśźż])\s*[,;]?\s*`,
    "i"
  );
  return hint.trim().replace(pattern, "").trim();
}

function extractMaterialFromItem(item: OrderExportPayload["items"][number]): string {
  const hint = String(item.optionsHint ?? "").trim();
  return stripQuantityPrefix(hint, String(item.unit ?? "")) || String(item.name ?? "") || "-";
}

function extractFormatFromItem(item: OrderExportPayload["items"][number]): string {
  const payload = item.payload;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const p = payload as Record<string, unknown>;
    const val = String(p.format ?? "").trim();
    if (val) return val.toUpperCase();
  }

  const hint = String(item.optionsHint ?? "");
  const match = hint.match(/\b(A0\+?|A1\+?|A2|A3|A4|A5|A6|DL)\b/i);
  return match ? match[1].toUpperCase() : "";
}

function extractSidesFromItem(item: OrderExportPayload["items"][number]): string {
  const payload = item.payload;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const p = payload as Record<string, unknown>;
    const sidesRaw = String(p.sides ?? "").toLowerCase();
    if (sidesRaw.includes("dwu")) return "Dwustronne";
    if (sidesRaw.includes("jedno")) return "Jednostronne";
  }

  const hint = String(item.optionsHint ?? "").toLowerCase();
  if (hint.includes("dwustron")) return "Dwustronne";
  if (hint.includes("jednostron")) return "Jednostronne";
  return "";
}

function buildOrderExportProductLabel(item: OrderExportPayload["items"][number]): string {
  const category = String(item.category ?? "").trim();
  const name = String(item.name ?? "").trim();
  const format = extractFormatFromItem(item);

  if (/ulotk/i.test(category) || /ulotk/i.test(name)) {
    const base = "Ulotka";
    return [base, format].filter(Boolean).join(" ").trim();
  }

  // "|" jest separatorem pozycji po stronie serwera — w nazwie rozjeżdża ich liczbę (D-244).
  return (name || category || "Produkt").replace(/\|/g, "/").trim() || "Produkt";
}

// --- D-244: powierzchnia < 1 m², limity długości Materiał/Produkt ---------------------
const ORDER_MATERIAL_MAX = 500;
const ORDER_PRODUCT_MAX = 1000;
const ORDER_PART_SEPARATOR = " | ";
const AREA_PART_RE = /^\d[\d.,]*\s*m(?:2|²)$/i;
const AREA_PAREN_RE = /\s*\(\s*\d[\d.,]*\s*m(?:2|²)\s*\)/gi;
const DIMS_PART_RE = /^\d+(?:[.,]\d+)?\s*(?:cm|mm)?\s*[x×]\s*\d+(?:[.,]\d+)?\s*(?:cm|mm)$/i;

interface DescriptionPart {
  /** Dokładna powierzchnia (np. "0,235 m²") — nigdy nie jest ucinana. */
  area: string;
  /** Wymiary (np. "470x500 mm") — pomijane dopiero przy bardzo dużym koszyku. */
  dims: string;
  /** Reszta opisu — jedyna część, którą wolno skracać. */
  tail: string;
}

function composePart(p: DescriptionPart, tailCap: number, withDims: boolean): string {
  const tail =
    p.tail.length <= tailCap
      ? p.tail
      : tailCap <= 0
        ? ""
        : `${p.tail.slice(0, tailCap - 1).trimEnd()}…`;
  const out = [p.area, withDims ? p.dims : "", tail].filter(Boolean).join(", ");
  return out || "…";
}

/**
 * Skleja opisy pozycji separatorem " | " tak, by całość nie przekroczyła limitu serwera.
 * Liczba pozycji i separator zostają; skracana jest tylko reszta opisu ("…"), potem
 * pomijane są wymiary, powierzchnie zostają. Poniżej limitu tekst bez zmian.
 */
function fitDescriptionParts(parts: DescriptionPart[], limit: number): string {
  const join = (cap: number, withDims: boolean) =>
    parts.map((p) => composePart(p, cap, withDims)).join(ORDER_PART_SEPARATOR);
  const maxTail = parts.reduce((m, p) => Math.max(m, p.tail.length), 0);
  const full = join(maxTail, true);
  if (full.length <= limit) return full;
  for (let cap = maxTail - 1; cap >= 0; cap--) {
    const candidate = join(cap, true);
    if (candidate.length <= limit) return candidate;
  }
  const noDims = join(0, false);
  if (noDims.length <= limit) return noDims;
  // Ostateczność (setki pozycji): twarde cięcie, by zamówienie nie przepadło przez długość.
  return `${noDims.slice(0, limit - 1)}…`;
}

/**
 * D-255: ilością pozycji Druku CAD w koszyku jest długość w mm, a w arkuszu ma być liczba
 * arkuszy (jednostka „szt”). Długość i „N szt” zostają w opisie. Stare pozycje bez
 * `payload.sheets` (zapisane przed zmianą) idą jak dotąd.
 */
function withCadSheetQuantity(
  item: OrderExportPayload["items"][number]
): OrderExportPayload["items"][number] {
  if (!/druk cad/i.test(String(item.category ?? "")) || String(item.unit ?? "") !== "mm") {
    return item;
  }
  const p = item.payload;
  const sheets =
    p && typeof p === "object" && !Array.isArray(p)
      ? Number((p as Record<string, unknown>).sheets)
      : NaN;
  if (!Number.isFinite(sheets) || sheets < 1) return item;
  return { ...item, quantity: sheets, unit: "szt" };
}

function buildMaterialPart(
  item: OrderExportPayload["items"][number],
  isSubOneUnit: boolean
): DescriptionPart {
  // „|” rozdziela pozycje po stronie serwera — w opisie rozjeżdża ich liczbę (jak w nazwie).
  const material = extractMaterialFromItem(item).replace(/\|/g, "/");
  if (!isSubOneUnit) return { area: "", dims: "", tail: material };

  const unitRaw = String(item.unit ?? "").trim();
  const unitLabel = /^m(?:2|²)$/i.test(unitRaw) ? "m²" : unitRaw;
  const area = `${formatAreaM2(Number(item.quantity))}${unitLabel ? ` ${unitLabel}` : ""}`;
  const pieces = material
    .replace(AREA_PAREN_RE, "")
    .split(/,\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
  let dims = "";
  const rest: string[] = [];
  for (const piece of pieces) {
    if (AREA_PART_RE.test(piece)) continue;
    if (!dims && DIMS_PART_RE.test(piece)) {
      dims = piece;
      continue;
    }
    rest.push(piece);
  }
  const tail = rest.join(", ");
  return { area, dims, tail: tail === "-" && (area || dims) ? "" : tail };
}

function buildAppsScriptCompactRow(payload: OrderExportPayload): AppsScriptCompactRowPayload {
  const createdAt = payload.createdAt ? new Date(payload.createdAt) : new Date();
  const safeDate = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
  const { firstName, lastName } = splitCustomerName(payload.customer.name);

  const date = new Intl.DateTimeFormat("pl-PL", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(safeDate);

  const time = new Intl.DateTimeFormat("pl-PL", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(safeDate);

  type ExportLine = {
    product: string;
    material: DescriptionPart;
    sides: string;
    quantity: number;
    unitPrice: number;
  };
  const grouped = new Map<string, ExportLine>();

  payload.items.forEach((rawItem, index) => {
    const item = withCadSheetQuantity(rawItem);
    const product = buildOrderExportProductLabel(item);
    const sides = extractSidesFromItem(item);
    const rawQuantity = Math.max(0, Number(item.quantity || 0));
    const totalPrice = Number(item.totalPrice || 0);
    // D-244: serwer sprawdza Σ(ilość × cena) z sumą zamówienia, a suma zawiera dopłaty i
    // EXPRESS — cena za sztukę to więc cena pozycji z dopłatami, nie sama stawka.
    const pricePerUnit =
      rawQuantity > 0 && totalPrice > 0 ? totalPrice / rawQuantity : Number(item.unitPrice || 0);
    // Serwer wymaga ilości >= 1: pozycja < 1 (np. 0,235 m²) idzie jako 1 usługa za całą cenę,
    // a dokładna powierzchnia stoi na początku Materiału.
    const isSubOneUnit = rawQuantity > 0 && rawQuantity < 1;
    const quantity = isSubOneUnit ? 1 : rawQuantity;
    const unitPrice = isSubOneUnit && totalPrice > 0 ? totalPrice : pricePerUnit;
    const material = buildMaterialPart(item, isSubOneUnit);

    // Pozycje < 1 m² nie są grupowane: każda niesie własną powierzchnię w opisie.
    const key = isSubOneUnit ? `#${index}` : `${product}|${material.tail}|${unitPrice.toFixed(2)}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.quantity += quantity;
      return;
    }

    grouped.set(key, { product, material, sides, quantity, unitPrice });
  });

  const packedLines = Array.from(grouped.values());
  const totalSum = parseFloat(Number(payload.summary.total || 0).toFixed(2));

  const products = fitDescriptionParts(
    packedLines.map((line) => ({ area: "", dims: "", tail: line.product })),
    ORDER_PRODUCT_MAX
  );
  const materials = fitDescriptionParts(
    packedLines.map((line) => line.material),
    ORDER_MATERIAL_MAX
  );

  // jedno/dwustronne: unikalne, niepuste wartości
  const uniqueSides = [...new Set(packedLines.map((l) => l.sides).filter(Boolean))];
  const sidesStr = uniqueSides.join(", ");

  // Ilosc sztuk: wartości każdego produktu rozdzielone separatorem " | "
  const qtyStr = packedLines.map((l) => l.quantity).join(" | ");
  // Cena za sztukę: wartości każdego produktu rozdzielone separatorem " | "
  const unitPriceStr = packedLines.map((l) => l.unitPrice.toFixed(2)).join(" | ");

  const notes = String(payload.customer.notes ?? "").trim();
  const addedBy = String(payload.customer.addedBy ?? "").trim();

  return {
    Data: date,
    Godzina: time,
    Firma: String(payload.customer.company ?? ""),
    "Kto dodał": addedBy,
    Imię: firstName,
    Nazwisko: lastName,
    NIP: String(payload.customer.nip ?? ""),
    Telefon: normalizePhoneDigits(String(payload.customer.phone ?? "")),
    Email: String(payload.customer.email ?? ""),
    Materiał: materials,
    "jedno/dwustronne": sidesStr,
    Produkt: products,
    "Ilosc sztuk": qtyStr,
    "Cena za sztukę": unitPriceStr,
    Uwagi: notes,
    "Suma (PLN)": Number(totalSum),
    Priorytet: String(payload.customer.priority ?? ""),
    Ekspres: payload.summary.hasExpress ? "TAK" : "NIE",
    RequestID: payload.requestId ?? "",
    "Rabat/Doliczenie %": Number(payload.summary.adjustmentPercent ?? 0),
  };
}

export function getOrderExportConfig(): OrderExportConfig {
  try {
    if (typeof localStorage === "undefined") return DEFAULT_CONFIG;
    const raw = localStorage.getItem(ORDER_EXPORT_CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<OrderExportConfig>;
    const parsedUrl = String(parsed.appsScriptUrl ?? "").trim();
    // client: build-time URL zawsze wygrywa — override z localStorage zignorowany.
    // dev/staging: override akceptowany gdy poprawny; inaczej fallback do build-time.
    const migratedUrl =
      APP_ENV === "client" || !isValidGasUrl(parsedUrl) ? CURRENT_APPS_SCRIPT_URL : parsedUrl;

    return {
      appsScriptUrl: migratedUrl,
      timeoutMs: Number(parsed.timeoutMs) > 0 ? Number(parsed.timeoutMs) : DEFAULT_CONFIG.timeoutMs,
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : DEFAULT_CONFIG.enabled,
      dryRun: typeof parsed.dryRun === "boolean" ? parsed.dryRun : false,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function setOrderExportConfig(config: Partial<OrderExportConfig>): OrderExportConfig {
  const current = getOrderExportConfig();
  const requestedUrl =
    config.appsScriptUrl !== undefined
      ? String(config.appsScriptUrl ?? "").trim()
      : current.appsScriptUrl;
  // Override URL akceptujemy tylko gdy poprawny; w innym wypadku trzymamy build-time / poprzedni.
  const nextUrl = isValidGasUrl(requestedUrl) ? requestedUrl : current.appsScriptUrl;
  if (config.appsScriptUrl !== undefined && requestedUrl && !isValidGasUrl(requestedUrl)) {
    console.error(
      `[orderExport] Odrzucono niepoprawny appsScriptUrl="${requestedUrl}" — wymagany https://script.google.com/.../exec.`
    );
  }

  const merged: OrderExportConfig = {
    ...current,
    ...config,
    appsScriptUrl: nextUrl,
  };

  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(ORDER_EXPORT_CONFIG_KEY, JSON.stringify(merged));
    }
  } catch {
    // ignore storage errors
  }

  return merged;
}

export function buildOrderExportPayload(
  cartItems: CartItem[],
  customer: CustomerData & { notes?: string }
): OrderExportPayload {
  const itemsCount = cartItems.length;
  const total = cartItems.reduce((sum, item) => sum + item.totalPrice, 0);
  const hasExpress = cartItems.some((i) => !!i.isExpress);

  return {
    source: "razdwa-web",
    createdAt: new Date().toISOString(),
    customer,
    summary: {
      itemsCount,
      total,
      hasExpress,
    },
    items: cartItems.map((item) => ({
      category: item.category,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
      isExpress: !!item.isExpress,
      optionsHint: item.optionsHint,
      payload: item.payload,
    })),
  };
}

const ORDER_DEDUP_WINDOW_MS = 90000;

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Requesty z dwóch niezależnych zakładek dla tego samego zamówienia mają
 * dostać identyczny requestId, żeby wpaść w istniejący dedup po RequestID
 * w handleOrderSave (Code.gs) — bez żadnej komunikacji między zakładkami.
 * Dlatego pomijamy pola różniące się między zakładkami mimo tej samej
 * treści (createdAt, requestId) i kubełkujemy czas zamiast go liczyć dokładnie.
 *
 * Świadomy kompromis: to samo w 100% zamówienie (ten sam klient, koszyk,
 * suma) wysłane dwa razy w tym samym 90-sekundowym oknie zawsze dostanie
 * ten sam requestId i zostanie zdedupowane do jednego wiersza — nawet
 * jeśli klient naprawdę chciał złożyć dwa odrębne zamówienia. Nie dodawać
 * do fingerprintu żadnego licznika/nonce w celu odróżnienia tego przypadku:
 * zepsułoby to dedup między kartami, który jest tu głównym celem. Ryzyko
 * uznane za akceptowalne — dane klienta czyszczą się po udanym zapisie
 * (main.ts), więc kolizja wymaga ręcznego powtórzenia identycznych danych
 * w 90s.
 */
export function computeOrderRequestId(
  payload: OrderExportPayload,
  now: number = Date.now()
): string {
  const customer = payload.customer;
  const items = [...payload.items]
    .map((item) => ({
      category: String(item.category ?? "")
        .trim()
        .toLowerCase(),
      name: String(item.name ?? "")
        .trim()
        .toLowerCase(),
      optionsHint: String(item.optionsHint ?? "")
        .trim()
        .toLowerCase(),
      quantity: Number(item.quantity || 0),
      unitPrice: Number(item.unitPrice || 0).toFixed(2),
      isExpress: !!item.isExpress,
    }))
    .sort((a, b) =>
      `${a.category}|${a.name}|${a.optionsHint}`.localeCompare(
        `${b.category}|${b.name}|${b.optionsHint}`
      )
    );

  const fingerprint = {
    name: String(customer.name ?? "")
      .trim()
      .toLowerCase(),
    phone: normalizePhoneDigits(String(customer.phone ?? "")),
    email: String(customer.email ?? "")
      .trim()
      .toLowerCase(),
    company: String(customer.company ?? "")
      .trim()
      .toLowerCase(),
    nip: String(customer.nip ?? "").trim(),
    notes: String(customer.notes ?? "")
      .trim()
      .toLowerCase(),
    items,
    total: Number(payload.summary.total || 0).toFixed(2),
    hasExpress: !!payload.summary.hasExpress,
    timeBucket: Math.floor(now / ORDER_DEDUP_WINDOW_MS),
  };

  return `order-${fnv1aHex(JSON.stringify(fingerprint))}`;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  input: string,
  init: RequestInit,
  retries = 1,
  baseDelayMs = 800
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(input, init);
    if (response.status < 500 || attempt === retries) return response;
    await sleep(baseDelayMs * (attempt + 1));
  }
  throw new Error("fetchWithRetry: unreachable");
}

async function readAppsScriptBody(response: Response): Promise<AppsScriptResponseBody | null> {
  try {
    const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
    if (contentType.includes("application/json")) {
      return (await response.json()) as AppsScriptResponseBody;
    }
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text) as AppsScriptResponseBody;
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

function evaluateGasResult(
  body: AppsScriptResponseBody | null,
  httpStatus: number,
  httpOk: boolean,
  fallbackMessage: string
): OrderExportResult {
  const bodyMessage =
    body && typeof body === "object" && "message" in body ? String(body.message ?? "") : "";

  // D-244: tekst sukcesu (fallbackMessage) nigdy nie trafia do odmowy — bez powodu z serwera
  // message zostaje puste, a UI pokazuje swój domyślny komunikat.
  if (!httpOk) {
    return {
      ok: false,
      status: httpStatus,
      message: bodyMessage || undefined,
      data: body,
      verified: false,
      errorType: "gas_error",
    };
  }

  if (body && typeof body === "object" && "ok" in body) {
    if (body.ok === false) {
      const d = body as Record<string, unknown>;
      const retryable = d.retryable === true ? true : undefined;
      return {
        ok: false,
        status: httpStatus,
        message: bodyMessage || undefined,
        data: body,
        verified: true,
        retryable,
        errorType: "gas_error",
      };
    }
    if (body.ok === true) {
      const d = body as Record<string, unknown>;
      const rawId = d.orderId ?? d.orderNumber ?? d.rowNumber ?? d.id ?? d.numer ?? d.nr;
      const orderId =
        rawId != null ? (typeof rawId === "number" ? rawId : String(rawId)) : undefined;
      return {
        ok: true,
        status: httpStatus,
        message: bodyMessage || fallbackMessage,
        data: body,
        verified: true,
        orderId,
      };
    }
  }

  // HTTP 200 + brak parsowalnego body → najpewniej HTML błędu z catch po stronie GAS.
  // Nie udajemy sukcesu — koszyk nie powinien się wyczyścić.
  if (body === null) {
    return {
      ok: false,
      status: httpStatus,
      verified: false,
      message:
        "GAS odpowiedział nie-JSONem (prawdopodobnie HTML błędu z catch po stronie Apps Script).",
      data: null,
      errorType: "gas_error",
    };
  }
  // HTTP 200 + parsowalne body bez pola ok — wynik niezweryfikowany, NIE jest sukcesem
  return {
    ok: false,
    status: httpStatus,
    message:
      "GAS odpowiedział HTTP 200 bez pola 'ok' — zapis niezweryfikowany. Sprawdź arkusz Sheets.",
    data: body,
    verified: false,
    unverified: true,
    errorType: "gas_error",
  };
}

export async function sendOrderToAppsScript(
  payload: OrderExportPayload,
  config: OrderExportConfig = getOrderExportConfig()
): Promise<OrderExportResult> {
  if (!config.enabled) {
    return { ok: false, message: "Wysyłka do Apps Script jest wyłączona." };
  }

  if (!config.appsScriptUrl) {
    return { ok: false, message: "Brak URL Apps Script Web App." };
  }

  if (config.dryRun) {
    return { ok: true, verified: true, message: "dry-run: zamówienie nie zostało wysłane." };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
  const compactPayload = buildAppsScriptCompactRow(payload);

  try {
    const response = await fetchWithRetry(
      config.appsScriptUrl,
      {
        method: "POST",
        mode: "cors",
        headers: {
          "Content-Type": "text/plain",
        },
        body: JSON.stringify(compactPayload),
        signal: controller.signal,
      },
      0
    );

    const responseBody = await readAppsScriptBody(response);
    return evaluateGasResult(
      responseBody,
      response.status,
      response.ok,
      "Zamówienie zapisane w arkuszu."
    );
  } catch (err) {
    const errorName = err instanceof Error ? err.name : "";
    const errorMessage = err instanceof Error ? err.message : "";
    const normalizedError = `${errorName} ${errorMessage}`.toLowerCase();
    const isCorsOrNetworkFailure =
      errorName !== "AbortError" &&
      (normalizedError.includes("failed to fetch") ||
        normalizedError.includes("networkerror") ||
        normalizedError.includes("load failed"));

    if (isCorsOrNetworkFailure) {
      let noCorsAlsoFailed = false;
      try {
        await fetch(config.appsScriptUrl, {
          method: "POST",
          mode: "no-cors",
          headers: {
            "Content-Type": "text/plain",
          },
          body: JSON.stringify(compactPayload),
          signal: controller.signal,
        });

        return {
          ok: false,
          status: 0,
          verified: false,
          unverified: true,
          errorType: "no_cors_sent",
          message:
            "Wysłano bez potwierdzenia odpowiedzi (fallback no-cors). Sprawdź arkusz Sheets — jeśli zamówienia nie ma, wyślij ponownie.",
        };
      } catch {
        noCorsAlsoFailed = true;
      }

      if (noCorsAlsoFailed) {
        return {
          ok: false,
          verified: false,
          errorType: "network",
          message: "Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.",
        };
      }
    }

    const isTimeout = err instanceof Error && err.name === "AbortError";
    const msg = isTimeout
      ? "Przekroczono limit czasu połączenia (15 s). Sprawdź internet i spróbuj ponownie."
      : `Nie udało się wysłać danych: ${(err as Error)?.message ?? "nieznany błąd"}. Sprawdź URL Web App i uprawnienia wdrożenia.`;

    return {
      ok: false,
      message: msg,
      verified: false,
      errorType: isTimeout ? "timeout" : "unknown",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface RemoteCatalogState {
  prices: Record<string, number | null>;
  variants: VariantDefinition[];
  /** null gdy GAS nie obsługuje jeszcze catalogRevision (stary Code.gs). */
  catalogRevision: number | null;
  /** null gdy GAS nie zwraca jeszcze znacznika czasu katalogu. */
  catalogUpdatedAt: string | null;
}

const priceEntrySchema = z.number().nullable();

/**
 * Arkusz Google Sheets to zewnętrzne wejście — literówka, pusta komórka albo
 * ręczna edycja może wysłać do klienta dane niezgodne z kształtem, który
 * oczekuje reszta aplikacji. Filtrujemy PER WPIS (nie całość na raz), żeby
 * jeden zepsuty rekord nie zablokował odświeżenia dobrych cen/wariantów.
 * safeKeySchema odrzuca przy okazji __proto__/prototype/constructor jako klucz.
 */
function sanitizeRemotePrices(raw: unknown): Record<string, number | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

  const result: Record<string, number | null> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const keyCheck = safeKeySchema.safeParse(key);
    if (!keyCheck.success) {
      console.warn(
        `[fetchStateFromAppsScript] odrzucono cenę "${key}": ${keyCheck.error.issues[0]?.message ?? "nieznany błąd"}`
      );
      continue;
    }
    const valueCheck = priceEntrySchema.safeParse(value);
    if (!valueCheck.success) {
      console.warn(
        `[fetchStateFromAppsScript] odrzucono cenę "${key}": ${valueCheck.error.issues[0]?.message ?? "nieznany błąd"}`
      );
      continue;
    }
    result[key] = valueCheck.data;
  }
  return result;
}

function sanitizeRemoteVariants(raw: unknown): VariantDefinition[] {
  if (!Array.isArray(raw)) return [];

  const result: VariantDefinition[] = [];
  for (const entry of raw) {
    const check = variantSchema.safeParse(entry);
    if (!check.success) {
      const key =
        entry && typeof entry === "object" && "key" in entry
          ? String((entry as { key: unknown }).key)
          : "?";
      console.warn(
        `[fetchStateFromAppsScript] odrzucono wariant "${key}": ${check.error.issues[0]?.message ?? "nieznany błąd"}`
      );
      continue;
    }
    result.push(check.data as VariantDefinition);
  }
  return result;
}

/**
 * `locked: true` = GAS odpowiedział ({ok:false, error:"locked"}), bo getState
 * czyta katalog pod tym samym lockiem co zapis i trafił w środku zapisu
 * kogoś innego — stan przejściowy (sekundy), nie awaria. `locked: false` =
 * sieć/timeout/HTTP error/nieprawidłowa odpowiedź — nieodróżnialne od siebie,
 * bo fetchWithRetry już wyczerpał swoje próby dla sieci/timeoutu (audyt S3:
 * ta sama zasada co fetchCatalogRevision — retry TYLKO dla sieci/timeoutu,
 * nigdy dla odpowiedzi serwera; "locked" jest odpowiedzią serwera, więc nie
 * dostaje automatycznego retry tutaj, tylko lepszy komunikat dla wołającego).
 */
export type FetchStateResult =
  | { ok: true; state: RemoteCatalogState }
  | { ok: false; locked: boolean };

export async function fetchStateFromAppsScript(
  config: OrderExportConfig = getOrderExportConfig()
): Promise<FetchStateResult> {
  if (!config.enabled || !config.appsScriptUrl) return { ok: false, locked: false };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const url = `${config.appsScriptUrl}?action=getState&t=${Date.now()}`;
    const response = await fetchWithRetry(url, {
      method: "GET",
      mode: "cors",
      signal: controller.signal,
    });

    if (!response.ok) return { ok: false, locked: false };

    const data = (await response.json()) as {
      ok?: unknown;
      error?: unknown;
      prices?: unknown;
      variants?: unknown;
      catalogRevision?: unknown;
      catalogUpdatedAt?: unknown;
    };

    if (data.ok === false) return { ok: false, locked: data.error === "locked" };

    return {
      ok: true,
      state: {
        prices: sanitizeRemotePrices(data.prices),
        variants: sanitizeRemoteVariants(data.variants),
        catalogRevision: parseRevision(data.catalogRevision),
        catalogUpdatedAt: typeof data.catalogUpdatedAt === "string" ? data.catalogUpdatedAt : null,
      },
    };
  } catch {
    return { ok: false, locked: false };
  } finally {
    clearTimeout(timeout);
  }
}

type CatalogRevisionAttempt =
  | { kind: "ok"; revision: number | null }
  | { kind: "http_error" }
  | { kind: "network_error" };

async function fetchCatalogRevisionOnce(
  config: OrderExportConfig
): Promise<CatalogRevisionAttempt> {
  if (!config.enabled || !config.appsScriptUrl) return { kind: "network_error" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const url = `${config.appsScriptUrl}?action=getRevision&t=${Date.now()}`;
    const response = await fetchWithRetry(url, {
      method: "GET",
      mode: "cors",
      signal: controller.signal,
    });
    if (!response.ok) return { kind: "http_error" };

    const data = (await response.json()) as { catalogRevision?: unknown };
    return { kind: "ok", revision: parseRevision(data.catalogRevision) };
  } catch {
    // fetch rzucił: AbortError (timeout) albo błąd sieci — jedyne dwa
    // przypadki, dla których warto ponowić raz. Odpowiedź serwera (nawet
    // błędna) trafia do gałęzi "http_error" powyżej i NIE jest ponawiana.
    return { kind: "network_error" };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Tani odczyt samej rewizji — używany przez odpytywanie (co 90 s, na
 * visibilitychange, online i przed zapisem) oraz przez przycisk „Spróbuj
 * ponownie pobrać wersję cennika".  Nie ściąga całego katalogu.
 *
 * Jeden retry WYŁĄCZNIE dla awarii sieci/timeoutu (fetch rzucił wyjątek) —
 * odpowiedź HTTP (nawet z błędem) nigdy nie jest ponawiana, bo powtórzenie
 * dałoby ten sam wynik i tylko wydłużyłoby oczekiwanie.
 *
 * Zwraca null, gdy GAS jest niedostępny ALBO nie obsługuje jeszcze
 * catalogRevision; rozróżnienie tych dwóch przypadków nie zmienia zachowania
 * klienta — w obu nie ma czego porównywać.
 */
export async function fetchCatalogRevision(
  config: OrderExportConfig = getOrderExportConfig()
): Promise<number | null> {
  let attempt = await fetchCatalogRevisionOnce(config);
  if (attempt.kind === "network_error") {
    attempt = await fetchCatalogRevisionOnce(config);
  }
  return attempt.kind === "ok" ? attempt.revision : null;
}

export interface CatalogSaveResult {
  ok: boolean;
  /** Rewizja po zapisie (ok) albo aktualna rewizja arkusza (konflikt). */
  catalogRevision: number | null;
  /** Znacznik czasu towarzyszący catalogRevision (ok) albo aktualnemu stanowi arkusza (konflikt). */
  catalogUpdatedAt: string | null;
  conflict?: boolean;
  noToken?: boolean;
  /** GAS nie zna typu catalog.save — wołający ma użyć starej ścieżki zapisu. */
  unsupported?: boolean;
  message?: string;
}

/**
 * Zapis całego katalogu (ceny + warianty) z kontrolą rewizji. GAS pod lockiem
 * porównuje baseRevision z aktualną rewizją i albo zapisuje całość, albo
 * zwraca revision_conflict NIC nie zapisując.
 *
 * Świadomie BEZ fallbacku no-cors: przy opaque odpowiedzi nie znamy nowej
 * rewizji, a ślepe ponowienie pełnego cennika mogłoby nadpisać cudzy nowszy
 * zapis. Błąd sieci zostawia zmiany lokalnie i wymaga ponownego "Zapisz cennik".
 */
export async function saveCatalogToAppsScript(
  payload: {
    prices: Record<string, number | null>;
    variants: VariantDefinition[];
    baseRevision: number;
  },
  config: OrderExportConfig = getOrderExportConfig()
): Promise<CatalogSaveResult> {
  if (!config.enabled || !config.appsScriptUrl) {
    return {
      ok: false,
      catalogRevision: null,
      catalogUpdatedAt: null,
      message: "Brak URL Apps Script Web App.",
    };
  }

  if (config.dryRun) {
    return {
      ok: true,
      catalogRevision: payload.baseRevision + 1,
      catalogUpdatedAt: new Date().toISOString(),
      message: "dry-run: katalog nie został wysłany.",
    };
  }

  const token = getAdminToken();
  if (!token) {
    return {
      ok: false,
      catalogRevision: null,
      catalogUpdatedAt: null,
      noToken: true,
      message: "Brak tokenu sesji. Zaloguj się ponownie do panelu ustawień.",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

  try {
    const response = await fetchWithRetry(config.appsScriptUrl, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({
        type: "catalog.save",
        token,
        baseRevision: payload.baseRevision,
        prices: payload.prices,
        variants: payload.variants,
      }),
      signal: controller.signal,
    });

    const body = (await readAppsScriptBody(response)) as Record<string, unknown> | null;
    const revision = parseRevision(body?.catalogRevision);
    const updatedAt = typeof body?.catalogUpdatedAt === "string" ? body.catalogUpdatedAt : null;
    const error = typeof body?.error === "string" ? body.error : "";
    const message = typeof body?.message === "string" ? body.message : "";

    if (body?.ok === true) {
      return { ok: true, catalogRevision: revision, catalogUpdatedAt: updatedAt, message };
    }

    if (error === "revision_conflict") {
      return {
        ok: false,
        catalogRevision: revision,
        catalogUpdatedAt: updatedAt,
        conflict: true,
        message,
      };
    }

    if (error === "unauthorized") {
      return {
        ok: false,
        catalogRevision: revision,
        catalogUpdatedAt: updatedAt,
        noToken: true,
        message,
      };
    }

    return {
      ok: false,
      catalogRevision: revision,
      catalogUpdatedAt: updatedAt,
      unsupported: !body || (!("ok" in body) && !error),
      message: message || `GAS odrzucił zapis katalogu (HTTP ${response.status}).`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      catalogRevision: null,
      catalogUpdatedAt: null,
      message: isAbort
        ? "Przekroczono limit czasu zapisu katalogu."
        : `Nie udało się zapisać katalogu: ${(err as Error)?.message ?? "nieznany błąd"}.`,
    };
  } finally {
    clearTimeout(timeout);
  }
}

// ── PIN ───────────────────────────────────────────────────────────────────────

export interface PinVerifyResult {
  ok: boolean;
  firstRun?: boolean;
  token?: string;
  error?: "wrong_pin" | "rate_limited" | "offline" | "server_error";
}

export interface PinSetResult {
  ok: boolean;
  error?: "wrong_current" | "invalid_pin" | "offline" | "server_error";
}

const PIN_POST_TIMEOUT_MS = 8000;

type PinPostAttempt =
  | { kind: "response"; data: Record<string, unknown> }
  | { kind: "not_configured" }
  | { kind: "network_error" };

async function pinPostOnce(body: Record<string, unknown>): Promise<PinPostAttempt> {
  const config = getOrderExportConfig();
  if (!config.enabled || !config.appsScriptUrl) return { kind: "not_configured" };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PIN_POST_TIMEOUT_MS);
  try {
    const response = await fetch(config.appsScriptUrl, {
      method: "POST",
      mode: "cors",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await readAppsScriptBody(response);
    if (data && typeof data === "object") {
      return { kind: "response", data: data as Record<string, unknown> };
    }
    // HTTP odpowiedział, ale bez sensownego ciała (np. pusta odpowiedź przy
    // zerwanym połączeniu) — traktujemy jak awarię sieci, wolno ponowić.
    return { kind: "network_error" };
  } catch {
    // fetch rzucił: AbortError (timeout) albo błąd sieci.
    return { kind: "network_error" };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Jeden retry WYŁĄCZNIE dla awarii sieci/timeoutu. Gdy serwer faktycznie
 * odpowiedział (choćby "wrong_pin", "rate_limited", "unauthorized" —
 * cokolwiek z realnym ciałem JSON), wynik NIE jest ponawiany: powtórzenie
 * dałoby ten sam błąd, a dla rate-limitu tylko przybliżyłoby blokadę.
 */
async function pinPost(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  let attempt = await pinPostOnce(body);
  if (attempt.kind === "network_error") {
    attempt = await pinPostOnce(body);
  }
  return attempt.kind === "response" ? attempt.data : null;
}

export async function verifyPinOnServer(pin?: string): Promise<PinVerifyResult> {
  const body: Record<string, unknown> = { action: "verifyPin" };
  if (pin && pin.length > 0) body.pin = pin;
  const data = await pinPost(body);
  if (!data) return { ok: false, error: "offline" };
  return data as unknown as PinVerifyResult;
}

export async function setPinOnServer(newPin: string, currentPin?: string): Promise<PinSetResult> {
  const body: Record<string, unknown> = { action: "setPin", newPin };
  if (currentPin) body.currentPin = currentPin;
  const data = await pinPost(body);
  if (!data) return { ok: false, error: "offline" };
  return data as unknown as PinSetResult;
}

export async function removePinOnServer(currentPin: string): Promise<PinSetResult> {
  const data = await pinPost({ action: "removePin", currentPin });
  if (!data) return { ok: false, error: "offline" };
  return data as unknown as PinSetResult;
}
