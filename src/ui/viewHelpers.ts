import { formatPLN } from "../core/money";
import { evaluatePriceMinimum } from "../core/priceMinimum";

export function setFieldHint(hintEl: HTMLElement | null, reason: string | null): void {
  if (!hintEl) return;
  hintEl.textContent = reason ?? "";
}

/**
 * D-102: jeden wzorzec „cena niedostępna" dla wszystkich widoków. Gdy cena ≤0
 * lub NaN (brak klucza cennika), pokazuje tekst-placeholder zamiast „0,00 zł",
 * wyłącza przycisk koszyka (aria-disabled, spójnie z globalną blokadą) i ustawia
 * hint — zamiast aktywnego przycisku i toasta dopiero po kliknięciu. Wyłącznie
 * prezentacja: formatuje PODANĄ, już policzoną cenę, nie liczy jej. Zwraca, czy
 * cena jest poprawna (>0), żeby widok mógł ustawić własny stan (np. blockedHints).
 *
 * `placeholder` parametryzowalny, bo Broszury historycznie pokazują samo „—";
 * domyślnie „— (do uzupełnienia)" dla pozostałych widoków.
 */
export function renderPriceResult(opts: {
  /** `null` = brak ceny (D-102, np. luka poza zakresem progów) — jak NaN/≤0, nigdy 0 zł. */
  totalPrice: number | null;
  totalEl: HTMLElement | null;
  button: HTMLButtonElement | null;
  unitPrice?: number;
  unitEl?: HTMLElement | null;
  hintEl?: HTMLElement | null;
  unavailableHint?: string;
  placeholder?: string;
}): boolean {
  const placeholder = opts.placeholder ?? "— (do uzupełnienia)";
  const valid = opts.totalPrice !== null && Number.isFinite(opts.totalPrice) && opts.totalPrice > 0;

  if (opts.totalEl) {
    opts.totalEl.textContent =
      valid && opts.totalPrice !== null ? formatPLN(opts.totalPrice) : placeholder;
  }
  if (opts.unitEl) {
    const u = opts.unitPrice;
    const unitValid = u !== undefined && Number.isFinite(u) && u > 0;
    opts.unitEl.textContent = unitValid ? formatPLN(u) : placeholder;
  }
  if (opts.button) setButtonGuarded(opts.button, valid);
  if (opts.hintEl) {
    setFieldHint(
      opts.hintEl,
      valid ? null : (opts.unavailableHint ?? "Brak ceny dla tych opcji — skontaktuj się z nami.")
    );
  }
  return valid;
}

export function flashFieldHints(hintEls: (HTMLElement | null)[]): void {
  for (const el of hintEls) {
    if (!el || !el.textContent) continue;
    el.classList.remove("ghost-hint--flash");
    void el.offsetWidth;
    el.classList.add("ghost-hint--flash");
    setTimeout(() => el.classList.remove("ghost-hint--flash"), 900);
  }
}

export function setButtonGuarded(btn: HTMLButtonElement, valid: boolean): void {
  btn.classList.toggle("is-disabled", !valid);
  btn.setAttribute("aria-disabled", String(!valid));
}

export function isButtonGuardDisabled(btn: HTMLButtonElement): boolean {
  return btn.getAttribute("aria-disabled") === "true";
}

/**
 * Montuje współdzielony box (np. checkboxy dopłat globalnych) w kanonicznym
 * regionie opcji formularza — elemencie z atrybutem data-region="options"
 * (kontrakt ADR-I §3). Gdy region nie istnieje, wraca do starej kotwicy:
 * wstawia box tuż przed podanym elementem (zwykle przycisk „Dodaj do
 * koszyka"). Dzięki temu widoki bez zadeklarowanego regionu działają bez
 * zmian, a migracja na kontrakt jest przyrostowa — region po regionie.
 *
 * `scope` to korzeń przeszukiwania (kontener widoku albo panel zakładki),
 * żeby w formularzu z wieloma zakładkami każda instancja trafiła do swojego
 * regionu, nie do pierwszego z brzegu.
 */
export function mountInOptionsRegion(
  box: HTMLElement,
  scope: ParentNode,
  fallbackAnchor: Element
): void {
  const region = scope.querySelector<HTMLElement>('[data-region="options"]');
  if (region) {
    region.appendChild(box);
  } else {
    fallbackAnchor.insertAdjacentElement("beforebegin", box);
  }
}

/**
 * Aktualizuje żywe podsumowanie dopłat w regionie data-region="summary"
 * (kontrakt ADR-I §3, luka §2.5). Gdy regionu brak, wraca do podanego hosta
 * (zwykle obszar wyniku), więc migracja jest przyrostowa. Idempotentne:
 * znajduje-lub-tworzy pojedynczy kontener .surcharge-summary wewnątrz hosta
 * i odbudowuje jego wiersze; pusta lista linii usuwa kontener (odznaczenie
 * ostatniej dopłaty nie zostawia sieroty).
 *
 * Każda linia to osobny wiersz blokowy .surcharge-summary-row (div, więc
 * jeden pod drugim). Odbudowa czyści dzieci przed dodaniem, więc powtórne
 * wołanie nie dubluje wierszy.
 *
 * Wyłącznie prezentacja — nie dotyka ceny. Linie buduje wołający z tego
 * samego źródła co opis koszyka (formatCheckedSurchargeSummary), żeby nazwa
 * i cena się nie rozjechały.
 */
export function updateSurchargeSummary(
  scope: ParentNode,
  fallbackHost: Element | null,
  lines: string[]
): void {
  const host = scope.querySelector<HTMLElement>('[data-region="summary"]') ?? fallbackHost;
  if (!host) return;

  let container = host.querySelector<HTMLElement>(":scope > .surcharge-summary");
  if (lines.length === 0) {
    container?.remove();
    return;
  }
  if (!container) {
    container = document.createElement("div");
    container.className = "surcharge-summary";
    container.style.marginTop = "6px";
    container.style.fontSize = "13px";
    container.style.color = "#64748b";
    host.appendChild(container);
  }
  container.textContent = "";
  for (const text of lines) {
    const row = document.createElement("div");
    row.className = "surcharge-summary-row";
    row.textContent = text;
    container.appendChild(row);
  }
}

/**
 * D-236: komunikat „minimalna cena usługi” — JEDNA funkcja UI dla wszystkich
 * kategorii (wzór updateSurchargeSummary). Znajduje-lub-tworzy pojedynczy
 * element .price-minimum-notice w regionie data-region="summary" (fallback:
 * podany host, zwykle obszar wyniku); `null` usuwa element. Tekst wyłącznie
 * przez textContent (treść pochodzi z katalogu). role="status" + aria-live
 * ogłasza komunikat czytnikom; ikona „⚠" sprawia, że informacja nie opiera się
 * tylko na kolorze (#b91c1c na białym ≥ 4.5:1). Zwraca element, żeby widok mógł
 * dopisać go do blockedHints i błysnąć nim przy kliknięciu zablokowanego koszyka.
 * Wyłącznie prezentacja — nie liczy i nie porównuje ceny (to evaluatePriceMinimum).
 */
export function updatePriceMinimumNotice(
  scope: ParentNode,
  fallbackHost: Element | null,
  text: string | null
): HTMLElement | null {
  const host = scope.querySelector<HTMLElement>('[data-region="summary"]') ?? fallbackHost;
  if (!host) return null;

  let notice = host.querySelector<HTMLElement>(":scope > .price-minimum-notice");
  if (text === null || text === "") {
    notice?.remove();
    return null;
  }
  if (!notice) {
    notice = document.createElement("div");
    notice.className = "price-minimum-notice";
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-live", "polite");
    notice.style.marginTop = "8px";
    notice.style.fontSize = "14px";
    notice.style.fontWeight = "600";
    notice.style.color = "#b91c1c";
    host.appendChild(notice);
  }
  notice.textContent = `⚠ ${text}`;
  return notice;
}

/**
 * D-242: jedno wywołanie dla formularza z kalkulatorem — porównuje cenę SAMEJ
 * usługi (przed dopłatami globalnymi i bez EXPRESS) z regułą minimum kategorii,
 * pokazuje/ukrywa komunikat pod wynikiem i ustawia stan przycisku koszyka.
 * `valid` = cena istnieje (nie „—”); `servicePrice` null/NaN = brak ceny, bez
 * komunikatu o minimum. Zwraca komunikat (do blockedHints → błysk po kliknięciu).
 */
export function applyPriceMinimumGuard(opts: {
  categoryId: string;
  servicePrice: number | null | undefined;
  valid: boolean;
  scope: ParentNode;
  host: Element | null;
  button: HTMLButtonElement | null;
}): { blocked: boolean; notice: HTMLElement | null } {
  const price = opts.servicePrice;
  const violation =
    opts.valid && typeof price === "number" && Number.isFinite(price)
      ? evaluatePriceMinimum(opts.categoryId, price)
      : null;
  const notice = updatePriceMinimumNotice(opts.scope, opts.host, violation?.message ?? null);
  if (opts.button) setButtonGuarded(opts.button, opts.valid && !violation);
  return { blocked: !!violation, notice };
}

// Tekst wyjątku wstawiamy przez textContent (nie innerHTML), żeby nie był interpretowany jako HTML (CodeQL).
export function renderLoadError(
  container: HTMLElement,
  err: unknown,
  prefix = "Błąd ładowania"
): void {
  const box = document.createElement("div");
  box.className = "error";
  box.textContent = `${prefix}: ${err instanceof Error ? err.message : String(err)}`;
  container.replaceChildren(box);
}
