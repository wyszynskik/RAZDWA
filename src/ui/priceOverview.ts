/**
 * Podgląd cennika (D-254): pełnoekranowe okno tylko do odczytu. Wszystkie dane
 * dają adaptery z src/core/priceOverview (te same funkcje liczące, co kalkulator);
 * tu tylko widok. Teksty użytkownika wstawiane wyłącznie przez textContent.
 * Widok niczego nie zapisuje: ani cen, ani wariantów, ani nazw w pamięci przeglądarki.
 */
import categories from "../../data/categories.json";
import { CATEGORY_REGISTRY } from "../core/categoryRegistry";
import { HOME_TILE_GROUPS, EXTERNAL_HOME_TILE_ID, getCategoryTileIds } from "../core/homeTiles";
import { formatPLN } from "../core/money";
import { buildCategoryOverview, OVERVIEW_ERROR_TEXT } from "../core/priceOverview/registry";
import {
  PRICE_SOURCE_LABELS,
  type CategoryOverview,
  type OverviewRow,
  type PriceSourceKind,
} from "../core/priceOverview/types";

export const UNSAVED_NOTICE = "Masz niezapisane zmiany. Podgląd pokazuje ostatnio zapisane ceny.";

const TILE_LABELS: Record<string, string> = {
  plakaty: "Plakaty A3-A0",
  "plakaty-a4-a3": "Plakaty A4-A3",
  "druk-cad": "Druk CAD wielkoformatowy",
};

const FALLBACK_TILES: Record<string, { name: string; icon: string }> = {
  uslugi: { name: "Usługi", icon: "assets/icons/handshake.svg" },
};

const STYLE_ID = "price-overview-style";

const CSS = `
.pov-dialog{border:0;padding:0;width:100vw;height:100vh;max-width:100vw;max-height:100vh;background:#f8fafc;color:#0f172a;font-family:inherit}
.pov-dialog::backdrop{background:rgba(15,23,42,.55)}
.pov-shell{display:flex;flex-direction:column;height:100%}
.pov-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;background:#fff;border-bottom:1px solid #cbd5e1}
.pov-bar h2{margin:0;font-size:20px}
.pov-back{min-height:44px;padding:0 16px;border:1px solid #1d4ed8;background:#1d4ed8;color:#fff;border-radius:8px;font-size:15px;cursor:pointer}
.pov-notice{margin:0;padding:8px 16px;background:#fef3c7;color:#78350f;border-bottom:1px solid #f59e0b;font-size:14px}
.pov-body{display:grid;grid-template-columns:minmax(280px,360px) minmax(0,1fr);gap:16px;flex:1;min-height:0;padding:12px 16px}
.pov-tiles{overflow:auto;padding-right:4px}
.pov-group-title{margin:10px 0 6px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#475569}
.pov-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.pov-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:64px;padding:6px 4px;border:2px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;font-size:11px;line-height:1.2;text-align:center;cursor:pointer}
.pov-tile img{width:22px;height:22px}
.pov-tile[aria-pressed="true"]{border-color:#1d4ed8;background:#dbeafe;color:#1e3a8a;font-weight:700}
.pov-tile:focus-visible,.pov-back:focus-visible{outline:3px solid #f59e0b;outline-offset:2px}
.pov-main{overflow:auto;min-width:0}
.pov-main h3{margin:0 0 4px;font-size:22px}
.pov-how{margin:0 0 8px;font-size:14px;color:#334155}
.pov-notes{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;padding:0;list-style:none}
.pov-notes li{padding:4px 8px;border:1px solid #cbd5e1;border-radius:999px;background:#fff;font-size:12px}
.pov-section{margin:14px 0 6px;font-size:15px;font-weight:700;color:#1e293b}
.pov-head,.pov-row{display:grid;grid-template-columns:minmax(120px,1.1fr) minmax(160px,1.3fr) minmax(0,2fr);gap:12px;align-items:start}
.pov-head{padding:4px 8px;font-size:12px;font-weight:700;color:#475569;border-bottom:2px solid #cbd5e1}
.pov-row{padding:8px;border-bottom:1px solid #e2e8f0;background:#fff}
.pov-label{font-weight:600;font-size:14px;overflow-wrap:anywhere}
.pov-note{display:block;margin-top:2px;font-size:12px;font-weight:400;color:#7c2d12}
.pov-badge{display:inline-block;padding:2px 8px;border-radius:999px;border:1px solid;font-size:12px;font-weight:700}
.pov-recipe{display:block;margin-top:4px;font-size:13px;color:#334155}
.pov-src-own{background:#dbeafe;color:#1e3a8a;border-color:#1d4ed8}
.pov-src-percent{background:#fef9c3;color:#713f12;border-color:#a16207}
.pov-src-same{background:#e2e8f0;color:#1e293b;border-color:#475569}
.pov-src-computed{background:#dcfce7;color:#14532d;border-color:#15803d}
.pov-src-free{background:#fff;color:#1e293b;border-color:#475569}
.pov-src-none{background:#fee2e2;color:#7f1d1d;border-color:#b91c1c}
.pov-cells{display:flex;flex-wrap:wrap;gap:6px}
.pov-cell{display:flex;flex-direction:column;min-width:64px;padding:2px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc}
.pov-qty{font-size:11px;color:#475569}
.pov-amt{font-size:14px;font-weight:700;font-variant-numeric:tabular-nums}
.pov-amt-none{color:#7f1d1d}
.pov-empty{margin:12px 0;padding:16px;border:1px dashed #475569;border-radius:8px;background:#fff;color:#334155}
.pov-error{padding:12px;border:1px solid #b91c1c;background:#fee2e2;color:#7f1d1d;border-radius:8px}
@media (max-width:900px){.pov-body{grid-template-columns:1fr;overflow:auto}.pov-tiles{overflow:visible}.pov-main{overflow:visible}.pov-head{display:none}.pov-row{grid-template-columns:1fr}}
`;

type Child = Node | string | false | null | undefined;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  for (const child of children) {
    if (child === false || child === null || child === undefined) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = h("style", { id: STYLE_ID });
  style.textContent = CSS;
  document.head.append(style);
}

interface TileMeta {
  id: string;
  name: string;
  icon: string;
}

function tileMeta(id: string): TileMeta | null {
  const found = (categories as Array<{ id: string; name: string; icon: string }>).find(
    (c) => c.id === id
  );
  const fallback = FALLBACK_TILES[id];
  const base = found ?? (fallback ? { id, ...fallback } : null);
  if (!base) return null;
  return { id, name: TILE_LABELS[id] ?? base.name, icon: base.icon };
}

/** Kafelek kategorii odpowiadający zakładce Ustawień (id z rejestru → id kafelka); brak = pierwszy. */
export function tileIdForSettingsCategory(settingsCategoryId: string | null | undefined): string {
  const tiles = getCategoryTileIds();
  if (settingsCategoryId) {
    if (tiles.includes(settingsCategoryId)) return settingsCategoryId;
    const entry = CATEGORY_REGISTRY.find((e) => e.baseId === settingsCategoryId);
    const route = entry?.routeIds.find((r) => tiles.includes(r));
    if (route) return route;
  }
  return tiles[0];
}

function renderRow(row: OverviewRow): HTMLElement {
  const kind: PriceSourceKind = row.source;
  const cells = h("div", { class: "pov-cells" });
  for (const c of row.cells) {
    cells.append(
      h(
        "span",
        { class: "pov-cell" },
        h("span", { class: "pov-qty" }, c.qty),
        h(
          "span",
          { class: c.amount === null ? "pov-amt pov-amt-none" : "pov-amt" },
          c.amount === null ? "—" : formatPLN(c.amount)
        )
      )
    );
  }
  if (row.cells.length === 0) {
    cells.append(
      h(
        "span",
        { class: "pov-cell" },
        h("span", { class: "pov-qty" }, "cena"),
        kind === "none"
          ? h("span", { class: "pov-amt pov-amt-none" }, "—")
          : h("span", { class: "pov-amt" }, kind === "free" ? "bez zmian" : "zależy od wydruku")
      )
    );
  }
  return h(
    "div",
    { class: "pov-row", role: "row" },
    h(
      "div",
      { class: "pov-label" },
      row.label,
      row.note ? h("span", { class: "pov-note" }, row.note) : null
    ),
    h(
      "div",
      {},
      h("span", { class: `pov-badge pov-src-${kind}` }, PRICE_SOURCE_LABELS[kind]),
      h("span", { class: "pov-recipe" }, row.recipe)
    ),
    cells
  );
}

function renderOverview(overview: CategoryOverview): HTMLElement {
  const main = h("div", {});
  if (overview.failed) {
    main.append(h("p", { class: "pov-error", role: "alert" }, OVERVIEW_ERROR_TEXT));
    return main;
  }
  main.append(
    h("h3", { tabindex: "-1" }, overview.title),
    h("p", { class: "pov-how" }, overview.howItWorks)
  );
  if (overview.surchargeNotes.length) {
    const list = h("ul", { class: "pov-notes", "aria-label": "Dopłaty i minimum" });
    for (const note of overview.surchargeNotes) list.append(h("li", {}, note));
    main.append(list);
  }
  if (overview.groups.length === 0) {
    main.append(
      h("p", { class: "pov-empty" }, "Nie ma tu jeszcze żadnej pozycji. Dodasz ją w Ustawieniach.")
    );
  }
  for (const group of overview.groups) {
    main.append(
      h("h4", { class: "pov-section" }, group.title),
      h(
        "div",
        { class: "pov-head", "aria-hidden": "true" },
        h("span", {}, "Materiał"),
        h("span", {}, "Skąd bierze się cena"),
        h("span", {}, "Ilość i cena")
      )
    );
    for (const row of group.rows) main.append(renderRow(row));
  }
  return main;
}

export interface PriceOverviewOptions {
  /** Kafelek, który ma się otworzyć (kategoria aktywnej zakładki Ustawień). */
  initialCategoryId?: string | null;
  /** Przycisk, który otworzył okno: dostaje fokus po zamknięciu. */
  opener?: HTMLElement | null;
  /** Czy w Ustawieniach są niezapisane zmiany (odczyt bez skutków ubocznych). */
  hasUnsavedChanges?: () => boolean;
}

export interface PriceOverviewHandle {
  close(): void;
  dialog: HTMLDialogElement;
}

export function openPriceOverview(options: PriceOverviewOptions = {}): PriceOverviewHandle {
  ensureStyle();
  const dialog = h("dialog", { class: "pov-dialog", "aria-label": "Podgląd cennika" });
  const back = h("button", { type: "button", class: "pov-back" }, "Wróć do Ustawień");
  const notice = h("p", { class: "pov-notice", role: "status" });
  const tilesHost = h("nav", { class: "pov-tiles", "aria-label": "Kategorie" });
  const main = h("main", { class: "pov-main" });
  notice.hidden = true;

  let selected = tileIdForSettingsCategory(options.initialCategoryId);
  const buttons = new Map<string, HTMLButtonElement>();

  const refreshNotice = (): void => {
    let dirty = false;
    try {
      dirty = options.hasUnsavedChanges?.() === true;
    } catch (error) {
      console.error("[podgląd cennika] stan zmian", error);
    }
    notice.textContent = dirty ? UNSAVED_NOTICE : "";
    notice.hidden = !dirty;
  };

  const select = (id: string): void => {
    selected = id;
    for (const [tileId, btn] of buttons) btn.setAttribute("aria-pressed", String(tileId === id));
    refreshNotice();
    main.replaceChildren(renderOverview(buildCategoryOverview(id)));
    main.scrollTop = 0;
  };

  for (const group of HOME_TILE_GROUPS) {
    const ids = group.ids.filter((id) => id !== EXTERNAL_HOME_TILE_ID);
    if (!ids.length) continue;
    const grid = h("div", { class: "pov-grid" });
    for (const id of ids) {
      const meta = tileMeta(id);
      if (!meta) continue;
      const icon = /\.svg$|^https?:/i.test(meta.icon)
        ? h("img", { src: meta.icon, alt: "", loading: "lazy" })
        : h("span", { "aria-hidden": "true" }, meta.icon);
      const btn = h(
        "button",
        { type: "button", class: "pov-tile", "aria-pressed": "false", "data-tile": id },
        icon,
        h("span", {}, meta.name)
      );
      btn.addEventListener("click", () => select(id));
      buttons.set(id, btn);
      grid.append(btn);
    }
    tilesHost.append(h("div", { class: "pov-group-title" }, group.title), grid);
  }

  dialog.append(
    h(
      "div",
      { class: "pov-shell" },
      h("div", { class: "pov-bar" }, h("h2", {}, "Podgląd cennika"), back),
      notice,
      h("div", { class: "pov-body" }, tilesHost, main)
    )
  );

  const opener = options.opener ?? null;
  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  dialog.addEventListener("close", () => {
    dialog.remove();
    opener?.focus();
  });
  back.addEventListener("click", close);

  document.body.append(dialog);
  dialog.showModal();
  select(selected);
  back.focus();
  return { close, dialog };
}
