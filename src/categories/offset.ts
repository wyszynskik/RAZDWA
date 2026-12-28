import { CategoryModule } from "../ui/router";

/**
 * OFFSET — cienki widok pustej kategorii. Nie ma własnego kalkulatora ani
 * tabel cen: wszystkie pozycje i progi dodaje właścicielka w Ustawieniach, a
 * renderuje je GENERYCZNY mechanizm podgrup (router.mountDynamicSubgroupsFor
 * montuje go po tym mount w markerze #dyn-subgroups-slot). Dlatego offset
 * celowo NIE jest w NATIVE_SUBGROUP_RENDERER_CATEGORIES ani
 * VIEW_SELF_MOUNTS_SUBGROUPS (core/variantKeys).
 *
 * Pusty stan: router wstawia host podgrup (#dyn-subgroups-host) BEZPOŚREDNIO
 * przed slotem (insertAdjacentElement "beforebegin"), więc host jest
 * poprzednim rodzeństwem komunikatu. Reguła CSS ~ ukrywa komunikat, gdy host
 * ma dzieci (są karty). Dzięki temu komunikat znika także wtedy, gdy warianty
 * dojdą dopiero po mount — przez startup sync / auto-apply katalogu z arkusza
 * (event "prices-updated" → router.mountDynamicSubgroupsFor) — bez własnego
 * nasłuchu w widoku (ViewContext.on nie zwraca funkcji odpinającej).
 */

export const offsetCategory: CategoryModule = {
  id: "offset",
  name: "OFFSET",
  mount: (container) => {
    container.innerHTML = `
      <div class="category-form">
        <style>
          /* Host podgrup (#dyn-subgroups-host) jest przed slotem, więc
             poprzedza komunikat — gdy ma karty, komunikat znika. */
          #dyn-subgroups-host:not(:empty) ~ .offset-empty-state { display: none; }
        </style>
        <h2>OFFSET</h2>
        <p style="color: #999; margin-bottom: 10px; font-size: 0.92em;">
          Druk offsetowy. Pozycje, progi ilości i dopłaty konfiguruje właścicielka w Ustawieniach.
        </p>
        <!-- Marker montażu generycznych podgrup (router.mountDynamicSubgroupsFor). -->
        <div id="dyn-subgroups-slot"></div>
        <div
          class="offset-empty-state"
          style="margin: 16px 0; padding: 16px; border: 1px dashed #d0d7e2; border-radius: 8px; background: #f7f9fb; color: #5a6a7a; font-size: 0.95em;"
        >
          <p style="margin: 0 0 6px 0; font-weight: 600; color: #2d3a4a;">Brak pozycji w tej kategorii.</p>
          <p style="margin: 0;">
            Ceny i progi ilości dodaje właścicielka w panelu Ustawień
            (OFFSET → „+ Dodaj nową rzecz”). Do czasu dodania pozycji nie ma tu nic do wyceny.
          </p>
        </div>
      </div>
    `;
  },
};
