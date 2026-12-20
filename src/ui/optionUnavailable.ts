import { isStoredPriceTombstoned } from "../core/compat";

/**
 * D-231, reguła 2: opcja doliczana (checkbox / usługa dodatkowa), której stawka
 * dostała trwałe ✕ (nagrobek `__deleted__`), zostaje na formularzu w tym samym
 * miejscu, ale jest wyszarzona (disabled + aria-disabled), z dopiskiem
 * „niedostępne"; nie da się jej zaznaczyć i nic nie dolicza. Zaznaczona w chwili
 * wczytania — odznaczamy (z `change`, żeby widok przeliczył cenę). Koszyk nie
 * jest blokowany.
 *
 * JEDEN helper dla wszystkich widoków: wołany centralnie przez router zaraz po
 * hydrateRateLabels (mount + prices-updated), więc widoki nie mają własnych kopii.
 * Rozpoznanie opcji:
 *  - `input[data-option-key="<klucz>"]` — checkbox związany z kluczem wprost,
 *  - `[data-rate-fixed="<klucz>"]` — rozpiętość ze stawką wewnątrz `<label>`
 *    z checkboxem (etykieta stawki dostaje „—" w hydrateRateLabels).
 * Kalkulatory i tak zwracają 0 dla opcji z nagrobkiem (obrona w głąb), więc stan
 * DOM nie jest jedynym zabezpieczeniem przed doliczeniem.
 */
const NOTE_ATTR = "data-option-unavailable-note";
const NOTE_TEXT = "niedostępne";

function findLabel(input: HTMLInputElement): HTMLElement | null {
  const wrapping = input.closest("label");
  if (wrapping) return wrapping as HTMLElement;
  if (input.id) {
    const root = input.getRootNode() as ParentNode;
    const byFor = root.querySelector?.(`label[for="${input.id}"]`);
    if (byFor) return byFor as HTMLElement;
  }
  return null;
}

/**
 * D-232: opcja zadanej ILOŚCI (Druk A4/A3: „Zadruk >25%” = pole liczby stron z
 * dopłatą) nie ma checkboxa — po ✕ pole jest wyszarzone, wyczyszczone, z
 * dopiskiem „niedostępne”, a kalkulator i tak liczy dopłatę jako 0.
 */
function applyQtyState(input: HTMLInputElement, unavailable: boolean): void {
  const next = input.nextElementSibling;
  const note = next?.hasAttribute(NOTE_ATTR) ? next : null;
  if (unavailable) {
    const hadValue = input.value !== "";
    input.value = "";
    input.disabled = true;
    input.setAttribute("aria-disabled", "true");
    input.style.opacity = "0.55";
    if (!note) {
      const span = document.createElement("span");
      span.setAttribute(NOTE_ATTR, "1");
      span.textContent = ` (${NOTE_TEXT})`;
      input.insertAdjacentElement("afterend", span);
    }
    if (hadValue) input.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  if (note) {
    note.remove();
    input.disabled = false;
    input.removeAttribute("aria-disabled");
    input.style.opacity = "";
  }
}

function applyState(input: HTMLInputElement, unavailable: boolean): void {
  if (input.type === "number") {
    applyQtyState(input, unavailable);
    return;
  }
  const label = findLabel(input);
  const card = input.closest<HTMLElement>(".option-card");
  const existingNote = label?.querySelector(`[${NOTE_ATTR}]`) ?? null;
  if (unavailable) {
    const wasChecked = input.checked;
    input.checked = false;
    input.disabled = true;
    input.setAttribute("aria-disabled", "true");
    if (label) {
      label.style.opacity = "0.55";
      label.style.cursor = "not-allowed";
      if (!existingNote) {
        const note = document.createElement("span");
        note.setAttribute(NOTE_ATTR, "1");
        note.textContent = ` (${NOTE_TEXT})`;
        label.appendChild(note);
      }
    }
    if (card) {
      card.setAttribute("aria-disabled", "true");
      card.dataset.checked = "false";
      card.classList.remove("checked");
      card.classList.add("is-unavailable");
      card.style.opacity = "0.55";
      card.style.pointerEvents = "none";
    }
    if (wasChecked) input.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (existingNote) {
    // Opcja wróciła (dodaj ponownie / nowy cennik) — zdejmujemy tylko to, co
    // sami nałożyliśmy (znacznik dopisku), nie ruszamy cudzego `disabled`.
    existingNote.remove();
    input.disabled = false;
    input.removeAttribute("aria-disabled");
    if (label) {
      label.style.opacity = "";
      label.style.cursor = "";
    }
    if (card) {
      card.removeAttribute("aria-disabled");
      card.classList.remove("is-unavailable");
      card.style.opacity = "";
      card.style.pointerEvents = "";
    }
  }
}

export function applyUnavailableOptions(root: ParentNode): void {
  if (!root || typeof root.querySelectorAll !== "function") return;
  applyUnavailableSelectOptions(root);
  root.querySelectorAll<HTMLInputElement>("input[data-option-key]").forEach((input) => {
    const key = input.dataset.optionKey;
    if (key) applyState(input, isStoredPriceTombstoned(key));
  });
  root.querySelectorAll<HTMLElement>("[data-rate-fixed]").forEach((span) => {
    const key = span.dataset.rateFixed;
    if (!key) return;
    const input = span.closest("label")?.querySelector<HTMLInputElement>("input[type='checkbox']");
    if (input && !input.hasAttribute("data-option-key")) {
      applyState(input, isStoredPriceTombstoned(key));
    }
  });
}

/**
 * Wariant dla opcji w `<select>` (np. „Wymiana wkładu" w Roll-up): atrybut
 * `data-option-keys="klucz1,klucz2"` — opcja jest niedostępna, gdy KTÓRYKOLWIEK
 * z kluczy ma ✕ (wymiana liczy się z dwóch stawek). Opcja zostaje na liście
 * (disabled + dopisek), a gdy była wybrana — wybór wraca do pierwszej dostępnej.
 */
export function applyUnavailableSelectOptions(root: ParentNode): void {
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll<HTMLOptionElement>("option[data-option-keys]").forEach((option) => {
    const keys = (option.dataset.optionKeys ?? "").split(",").filter(Boolean);
    const unavailable = keys.some((key) => isStoredPriceTombstoned(key));
    const base = option.dataset.optionLabel ?? option.textContent ?? "";
    if (option.dataset.optionLabel === undefined) option.dataset.optionLabel = base;
    if (unavailable) {
      option.disabled = true;
      option.setAttribute("aria-disabled", "true");
      option.textContent = `${base} (${NOTE_TEXT})`;
      const select = option.closest("select");
      if (select && select.value === option.value) {
        const fallback = Array.from(select.options).find((o) => !o.disabled && o.value !== "");
        select.value = fallback ? fallback.value : "";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    } else if (option.hasAttribute("aria-disabled")) {
      option.disabled = false;
      option.removeAttribute("aria-disabled");
      option.textContent = base;
    }
  });
}
