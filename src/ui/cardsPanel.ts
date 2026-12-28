/**
 * Panel „Karty w kalkulatorze” (D-252) w zakładce kategorii: kolejność kart, „Ukryj”/„Pokaż”
 * oraz „Opis i materiały”. Cała logika jest w src/core/cardsPanel.ts; tu tylko widok.
 * Teksty użytkownika wstawiane wyłącznie przez textContent. Zmiany są niezapisane do
 * „Zapisz cennik” — zapis robi wywołujący (port.commit), tak samo jak okno z D-248.
 */
import {
  MAX_MATERIAL_ROWS,
  buildCardLines,
  canMove,
  describeCardPosition,
  moveCard,
  setCardHidden,
  setCardLegend,
  setGroupMaterialOptions,
  validateMaterialRows,
  type CardLine,
  type CardsState,
  type IsCardGroup,
  type MaterialRowError,
  type MaterialRowInput,
  type MoveDirection,
} from "../core/cardsPanel";

export interface CardsPanelPort {
  /** Aktywna kategoria albo null, gdy nie ma panelu (kategoria bez opisu). */
  categoryId(): string | null;
  /** Które grupy kategorii są kartami, a nie danymi formularza (D-253). */
  isCard(categoryId: string): IsCardGroup;
  /** Bieżący stan razem z niezapisanymi zmianami. */
  state(): CardsState;
  /** Zapisuje stan jako niezapisane zmiany i odświeża widok (wywołuje render panelu). */
  commit(next: CardsState): void;
  /** Wpisane, ale niezatwierdzone ceny: false = przerwij akcję (flushOrReport). */
  guard(): boolean;
}

interface EditorState {
  id: string;
  legend: string;
  rows: MaterialRowInput[];
  errors: MaterialRowError[];
}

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

export interface CardsPanel {
  render(): void;
}

export function createCardsPanel(host: HTMLElement, port: CardsPanelPort): CardsPanel {
  let editor: EditorState | null = null;
  let editorCategory: string | null = null;
  let pendingFocus: string | null = null;
  let liveText = "";

  const now = (): string => new Date().toISOString();
  // Stały element komunikatów: wymieniany razem z widokiem nie byłby odczytany przez czytnik.
  const live = h("p", { class: "cards-panel-live", role: "status", "aria-live": "polite" });
  const body = h("div", { class: "cards-panel-body" });
  host.replaceChildren(live, body);

  function focusSelector(selector: string): void {
    host.querySelector<HTMLElement>(selector)?.focus();
  }

  function cardButton(line: CardLine, action: string, label: string, text: string): HTMLElement {
    const disabled =
      (action === "up" && !canMove(line, "up")) || (action === "down" && !canMove(line, "down"));
    const button = h(
      "button",
      {
        type: "button",
        class: `btn-secondary cards-panel-btn${disabled ? " is-disabled" : ""}`,
        "data-card": line.id,
        "data-action": action,
        "aria-label": label,
        ...(disabled ? { "aria-disabled": "true" } : {}),
        ...(action === "edit"
          ? {
              "aria-expanded": editor?.id === line.id ? "true" : "false",
              "aria-controls": `cards-editor-${cssId(line.id)}`,
            }
          : {}),
      },
      text
    );
    return button;
  }

  function cssId(id: string): string {
    return id.replace(/[^a-zA-Z0-9_-]/g, "_");
  }

  function applyMove(line: CardLine, direction: MoveDirection): void {
    if (!canMove(line, direction) || !port.guard()) return;
    const categoryId = port.categoryId();
    if (!categoryId) return;
    const next = moveCard(
      categoryId,
      port.state(),
      line.id,
      direction,
      now(),
      port.isCard(categoryId)
    );
    const moved = buildCardLines(
      categoryId,
      next.variants,
      next.registry,
      port.isCard(categoryId)
    ).find((l) => l.id === line.id);
    liveText = moved ? describeCardPosition(moved) : "";
    pendingFocus = `button[data-card="${CSS.escape(line.id)}"][data-action="${direction}"]`;
    port.commit(next);
  }

  function applyHidden(line: CardLine): void {
    if (!port.guard()) return;
    const categoryId = port.categoryId();
    if (!categoryId) return;
    const state = port.state();
    // „Pokaż” także ujednolica progi o różnej widoczności.
    const hide = !(line.hidden || line.mixedVisibility);
    liveText = hide
      ? `${line.name}: ukryty, klient go nie widzi. Zapisz cennik, żeby zmiana weszła w życie.`
      : `${line.name}: widoczny dla klienta po zapisaniu cennika.`;
    pendingFocus = `button[data-card="${CSS.escape(line.id)}"][data-action="toggle"]`;
    port.commit({
      registry: state.registry,
      variants: setCardHidden(state.variants, line, hide, now()),
    });
  }

  function openEditor(line: CardLine): void {
    if (editor?.id === line.id) {
      editor = null;
      pendingFocus = `button[data-card="${CSS.escape(line.id)}"][data-action="edit"]`;
      render();
      return;
    }
    editor = {
      id: line.id,
      legend: line.legend,
      rows: line.materialSizeOptions.length
        ? line.materialSizeOptions.map((o) => ({ ...o }))
        : [{ material: "", size: "" }],
      errors: [],
    };
    editorCategory = port.categoryId();
    pendingFocus = `#cards-editor-${cssId(line.id)} [data-field="legend"]`;
    render();
  }

  function applyEditor(line: CardLine): void {
    if (!editor || !port.guard()) return;
    const categoryId = port.categoryId();
    if (!categoryId) return;
    const checked = validateMaterialRows(editor.rows);
    if (!checked.ok) {
      editor.errors = checked.errors;
      const first = checked.errors[0];
      pendingFocus =
        first.field === "list"
          ? `#cards-editor-${cssId(line.id)} [data-action="add-row"]`
          : `#cards-editor-${cssId(line.id)} [data-row="${first.index}"][data-field="${first.field}"]`;
      render();
      return;
    }
    const state = port.state();
    const now1 = now();
    const legendDone = setCardLegend(state.variants, line, editor.legend, now1);
    const variants = setGroupMaterialOptions(
      legendDone,
      categoryId,
      line.groupPrefix,
      checked.options,
      now1
    );
    editor = null;
    liveText = `${line.name}: opis i materiały zapisane. Zapisz cennik, żeby zmiana weszła w życie.`;
    pendingFocus = `button[data-card="${CSS.escape(line.id)}"][data-action="edit"]`;
    port.commit({ registry: state.registry, variants });
  }

  function errorFor(index: number, field: "material" | "size"): MaterialRowError | undefined {
    return editor?.errors.find((e) => e.index === index && e.field === field);
  }

  function buildEditor(line: CardLine): HTMLElement {
    const state = editor as EditorState;
    const base = `cards-editor-${cssId(line.id)}`;
    const rows = h("div", { class: "cards-panel-materials" });
    state.rows.forEach((row, index) => {
      const err = errorFor(index, "material");
      const matId = `${base}-material-${index}`;
      const sizeId = `${base}-size-${index}`;
      const material = h("input", {
        type: "text",
        id: matId,
        class: "settings-input",
        maxlength: "80",
        autocomplete: "off",
        "data-row": String(index),
        "data-field": "material",
        ...(err ? { "aria-invalid": "true", "aria-describedby": `${matId}-err` } : {}),
      });
      material.value = row.material;
      material.addEventListener("input", () => {
        state.rows[index].material = material.value;
      });
      const size = h("input", {
        type: "text",
        id: sizeId,
        class: "settings-input",
        maxlength: "80",
        autocomplete: "off",
        "data-row": String(index),
        "data-field": "size",
      });
      size.value = row.size;
      size.addEventListener("input", () => {
        state.rows[index].size = size.value;
      });
      const remove = h(
        "button",
        {
          type: "button",
          class: "btn-secondary cards-panel-btn",
          "data-action": "remove-row",
          "data-row": String(index),
          "aria-label": `Usuń materiał, wiersz ${index + 1}`,
        },
        "✕"
      );
      remove.addEventListener("click", () => {
        state.rows.splice(index, 1);
        state.errors = [];
        if (state.rows.length === 0) state.rows.push({ material: "", size: "" });
        pendingFocus = `#${base} [data-action="add-row"]`;
        render();
      });
      rows.append(
        h(
          "div",
          { class: "cards-panel-material-row" },
          h("label", { for: matId }, `Materiał ${index + 1}`),
          material,
          h("label", { for: sizeId }, `Rozmiar ${index + 1}`),
          size,
          remove,
          err &&
            h("p", { id: `${matId}-err`, class: "cards-panel-error", role: "alert" }, err.message)
        )
      );
    });

    const listError = state.errors.find((e) => e.field === "list");
    const addRow = h(
      "button",
      {
        type: "button",
        class: `btn-secondary cards-panel-btn${state.rows.length >= MAX_MATERIAL_ROWS ? " is-disabled" : ""}`,
        "data-action": "add-row",
        ...(state.rows.length >= MAX_MATERIAL_ROWS ? { "aria-disabled": "true" } : {}),
      },
      "+ Dodaj"
    );
    addRow.addEventListener("click", () => {
      if (state.rows.length >= MAX_MATERIAL_ROWS) return;
      state.rows.push({ material: "", size: "" });
      state.errors = [];
      pendingFocus = `#${base} [data-row="${state.rows.length - 1}"][data-field="material"]`;
      render();
    });

    const legend = h("input", {
      type: "text",
      id: `${base}-legend`,
      class: "settings-input",
      maxlength: "200",
      autocomplete: "off",
      "data-field": "legend",
    });
    legend.value = state.legend;
    legend.addEventListener("input", () => {
      state.legend = legend.value;
    });

    const apply = h("button", { type: "button", class: "btn-primary cards-panel-btn" }, "Zastosuj");
    apply.addEventListener("click", () => applyEditor(line));
    const cancel = h(
      "button",
      { type: "button", class: "btn-secondary cards-panel-btn" },
      "Anuluj"
    );
    cancel.addEventListener("click", () => {
      editor = null;
      pendingFocus = `button[data-card="${CSS.escape(line.id)}"][data-action="edit"]`;
      render();
    });

    return h(
      "div",
      {
        id: base,
        class: "cards-panel-editor",
        role: "group",
        "aria-label": `Opis i materiały: ${line.name}`,
      },
      h("label", { for: `${base}-legend` }, "Opis pod nazwą"),
      legend,
      h("p", { class: "cards-panel-hint" }, "Opis dotyczy całego produktu. Puste pole usuwa opis."),
      h("p", { class: "cards-panel-subtitle" }, "Materiały do wyboru przez klienta"),
      h(
        "p",
        { class: "cards-panel-hint" },
        "Ta sama cena dla każdego. Inna cena = osobny produkt."
      ),
      line.showGroupName
        ? h("p", { class: "cards-panel-hint" }, "Lista dotyczy całej grupy produktów.")
        : null,
      rows,
      listError && h("p", { class: "cards-panel-error", role: "alert" }, listError.message),
      h("div", { class: "cards-panel-editor-actions" }, addRow, apply, cancel)
    );
  }

  function render(): void {
    const categoryId = port.categoryId();
    body.replaceChildren();
    if (!categoryId) {
      host.hidden = true;
      return;
    }
    if (editorCategory !== categoryId) {
      editor = null;
      editorCategory = categoryId;
    }
    const state = port.state();
    const lines = buildCardLines(
      categoryId,
      state.variants,
      state.registry,
      port.isCard(categoryId)
    );
    // Pusta kategoria: panelu nie ma.
    if (lines.length === 0) {
      host.hidden = true;
      return;
    }
    host.hidden = false;

    const list = h("ol", { class: "cards-panel-list" });
    for (const line of lines) {
      const toggle = cardButton(
        line,
        "toggle",
        `${line.hidden || line.mixedVisibility ? "Pokaż" : "Ukryj"}: ${line.name}`,
        line.hidden || line.mixedVisibility ? "Pokaż" : "Ukryj"
      );
      toggle.addEventListener("click", () => applyHidden(line));
      const up = cardButton(line, "up", `Przesuń w górę: ${line.name}`, "↑");
      up.addEventListener("click", () => applyMove(line, "up"));
      const down = cardButton(line, "down", `Przesuń w dół: ${line.name}`, "↓");
      down.addEventListener("click", () => applyMove(line, "down"));
      const edit = cardButton(line, "edit", `Opis i materiały: ${line.name}`, "Opis i materiały");
      edit.addEventListener("click", () => openEditor(line));

      list.append(
        h(
          "li",
          { class: "cards-panel-item", "data-card-row": line.id },
          h(
            "div",
            { class: "cards-panel-row" },
            h(
              "div",
              { class: "cards-panel-name" },
              h("strong", {}, line.name),
              line.showGroupName &&
                h("span", { class: "cards-panel-group" }, `Grupa: ${line.groupName}`),
              line.hidden &&
                h("span", { class: "cards-panel-badge" }, "Ukryty: klient go nie widzi"),
              line.mixedVisibility &&
                h(
                  "span",
                  { class: "cards-panel-badge cards-panel-badge--warn" },
                  "Klient go nie widzi: nakłady mają różną widoczność. Kliknij „Pokaż” albo „Ukryj”."
                )
            ),
            h("div", { class: "cards-panel-actions" }, up, down, toggle, edit)
          ),
          editor?.id === line.id && buildEditor(line)
        )
      );
    }

    body.append(
      h("h3", { id: "cards-panel-title", class: "cards-panel-title" }, "Karty w kalkulatorze"),
      h(
        "p",
        { class: "cards-panel-help" },
        "Ustaw kolejność kart, ukryj produkt bez usuwania cen albo wpisz opis i materiały. Zmiany zapisze przycisk „Zapisz cennik”."
      ),
      list
    );
    host.setAttribute("aria-labelledby", "cards-panel-title");

    // Klik w zablokowaną strzałkę nic nie robi, ale fokus zostaje na przycisku.
    live.textContent = "";
    if (liveText) {
      const text = liveText;
      setTimeout(() => {
        live.textContent = text;
      }, 50);
    }
    liveText = "";
    if (pendingFocus) {
      const selector = pendingFocus;
      pendingFocus = null;
      focusSelector(selector);
    }
  }

  return { render };
}
