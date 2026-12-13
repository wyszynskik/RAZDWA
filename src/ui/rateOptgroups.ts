import { formatRatePercent } from "../core/rateLabels";
import { resolveStoredPrice } from "../core/compat";

/**
 * Ożywia etykiety <optgroup> zależne od stawki z cennika (np. „Satyna (+12%)").
 * Dla każdego optgroup z atrybutem data-rate-optgroup (klucz ceny) czyta żywą
 * stawkę z tego samego klucza, co ścieżka liczenia (resolveStoredPrice), i
 * wstawia ją do szablonu z data-rate-label, podmieniając znacznik {rate} na
 * sformatowany procent. Zmienia WYŁĄCZNIE prezentację — nie dotyka ceny.
 *
 * Etykiety <optgroup> to atrybut, nie tekst, więc nie da się ich owinąć spanem
 * i hydrateRateLabels ich nie obejmuje — stąd osobny helper. Wołany centralnie
 * w routerze po wstawieniu szablonu (mount) oraz w handlerze "prices-updated",
 * tak samo jak hydrateRateLabels, żeby etykieta aktualizowała się po zmianie
 * stawki w panelu bez przeładowania. Stabilny selektor (atrybut), bez polegania
 * na dotychczasowym tekście etykiety.
 */
export function hydrateRateOptgroups(root: ParentNode): void {
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll<HTMLElement>("optgroup[data-rate-optgroup]").forEach((el) => {
    const key = el.dataset.rateOptgroup;
    const template = el.dataset.rateLabel;
    if (!key || !template) return;
    const parsedDefault = Number(el.dataset.rateDefault ?? "0");
    const def = Number.isFinite(parsedDefault) ? parsedDefault : 0;
    const rate = formatRatePercent(resolveStoredPrice(key, def));
    el.setAttribute("label", template.replace("{rate}", rate));
  });
}
