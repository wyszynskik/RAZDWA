/**
 * Okno „Dodaj nową rzecz” (D-248): trzy kroki — co dodać, dane, sprawdzenie i
 * zapis. Buduje się z opisu kategorii (src/config/addItemCategories.ts), a stan
 * cennika, próbę ceny i zapis dostaje przez AddItemPort, więc nie zna kategorii.
 *
 * Do kliknięcia „Zapisz w cenniku” okno niczego nie zmienia. Teksty wpisane przez
 * użytkownika trafiają do DOM wyłącznie przez textContent / value.
 */
import {
  choicePriceLabel,
  countText,
  describeChange,
  describePlanCounts,
  describeTakenKey,
  unitForms,
  describeTierWarnings,
  findProductByName,
  formatExactPrice,
  formatUnitPriceLine,
  isBlankRow,
  listExistingProducts,
  looksLikeTable,
  MAX_TABLE_ROWS,
  parsePastedTable,
  parsePriceText,
  parseQuantityInput,
  planAddItem,
  planFingerprint,
  usesNamedItems,
  usesQuantityTable,
  validateDraft,
  type AddItemCatalog,
  type AddItemCategoryDescription,
  type AddItemChoice,
  type AddItemDraft,
  type AddItemPlan,
  type AddItemRules,
  type DraftError,
  type ExistingProduct,
  type TableRowInput,
} from "../core/addItem";

export interface AddItemSaveOutcome {
  status: "ok" | "konflikt" | "niezsynchronizowane" | "brak-sesji" | "zablokowane";
  message: string;
  warning?: string;
}

export interface AddItemPreview {
  /** null = kalkulator pokaże „—”. */
  total: number | null;
  /** Powód braku ceny albo uwaga o minimalnej cenie. */
  note: string | null;
}

/** Wszystko, czego okno potrzebuje od panelu Ustawień. */
export interface AddItemPort {
  description: AddItemCategoryDescription;
  categoryLabel: string;
  rules: AddItemRules;
  /** Bieżący cennik razem z niezapisanymi zmianami. */
  getCatalog(): AddItemCatalog;
  nameProblem(name: string): string | null;
  /** Reguły kategorii dla całego nowego produktu (np. papier spoza formularza). */
  draftProblem(draft: AddItemDraft): DraftError | null;
  /** Podpowiedzi do pól materiału i rozmiaru; pole przyjmuje też inny tekst. */
  suggestions?: Partial<Record<"material" | "size", { value: string; label: string }[]>>;
  /** Przejście do zwykłego formularza kreatora z tym, co już wpisano; brak = bez przycisku. */
  usePlainForm?(draft: AddItemDraft): void;
  describePlacement(draft: AddItemDraft): string;
  preview(plan: AddItemPlan, qty: number): AddItemPreview;
  /** Inne zmiany, które ten sam zapis wyśle do arkusza. */
  otherChanges(): { items: string[]; earlierUnsent: boolean };
  isSaving(): boolean;
  /** true = arkusz ma nowszy cennik; brak sieci i nieznana wersja = false. */
  isSheetNewer(): Promise<boolean>;
  /** Cała lista albo nic. */
  apply(plan: AddItemPlan): { ok: true } | { ok: false; message: string };
  save(): Promise<AddItemSaveOutcome>;
  openCalculator(): void;
}

const EXTEND = "extend";
const START_ROWS = 3;

interface DialogData {
  step: 1 | 2 | 3;
  /** Id wyboru z opisu albo EXTEND. */
  choiceId: string;
  draft: AddItemDraft;
}

/** Wpisane dane po konflikcie albo przerysowaniu widoku; żyją do odświeżenia strony. */
const remembered = new Map<string, DialogData>();

const blankRow = (): TableRowInput => ({ qty: "", price: "" });
const blankRows = (): TableRowInput[] => Array.from({ length: START_ROWS }, blankRow);

type Child = Node | string | null | false;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string | boolean | undefined> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? "" : value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", { type: "button", class: className }, label);
  node.addEventListener("click", onClick);
  return node;
}

function note(kind: "warn" | "info" | "error", text: string): HTMLElement {
  const icon = kind === "info" ? "ℹ️" : "⚠️";
  return el(
    "p",
    { class: `add-item-note add-item-note--${kind}` },
    el("span", { "aria-hidden": "true" }, icon),
    el("span", {}, text)
  );
}

export interface AddItemDialogHandle {
  /** Wyjście z widoku: usuwa okno; wpisane, niezapisane dane wracają po ponownym otwarciu. */
  destroy(): void;
}

export function openAddItemDialog(
  port: AddItemPort,
  opener: HTMLElement,
  onClosed: () => void = () => {}
): AddItemDialogHandle {
  const { description, rules } = port;
  const memoryKey = description.categoryId;
  const products = (): ExistingProduct[] => listExistingProducts(port.getCatalog(), rules);

  let data: DialogData = {
    step: 1,
    choiceId: description.choices[0].id,
    draft: {
      scheme: description.choices[0].calcScheme,
      existingPrefix: null,
      name: "",
      material: "",
      size: "",
      rows: blankRows(),
      price: "",
    },
  };
  let restored = false;
  /** Pytanie „Taki produkt już jest” w kroku 2. */
  let nameClash: ExistingProduct | null = null;
  let showErrors = false;
  let stepNote: { kind: "warn" | "info" | "error"; text: string } | null = null;
  let consent = false;
  let busy = false;
  /** Lista weszła do cennika — kolejne próby tylko ponawiają zapis. */
  let applied: AddItemPlan | null = null;
  let finished = false;
  let keepOnClose = false;
  let destroyed = false;

  const dialog = el("dialog", { class: "add-item", "aria-labelledby": "add-item-title" });
  const title = el("h2", { id: "add-item-title", tabindex: "-1" });
  const stepInfo = el("p", { class: "add-item-step" });
  const closeBtn = button("✕", "add-item-close", () => requestClose());
  closeBtn.setAttribute("aria-label", "Zamknij okno");
  const body = el("div", { class: "add-item-body" });
  const footer = el("div", { class: "add-item-footer" });
  dialog.append(
    el(
      "div",
      { class: "add-item-frame" },
      el("div", { class: "add-item-head" }, el("div", {}, title, stepInfo), closeBtn),
      body,
      footer
    )
  );

  const isExtend = (): boolean => data.choiceId === EXTEND;
  const forms = unitForms(description.unit, description);
  const currentChoice = (): AddItemChoice =>
    description.choices.find((c) => c.id === data.choiceId) ??
    description.choices.find((c) => usesQuantityTable(c.calcScheme)) ??
    description.choices[0];
  const namedItems = (): boolean => usesNamedItems(data.draft.scheme);
  /** Jeden sposób i nic do dopisania: krok wyboru byłby pustym kliknięciem. */
  const skipsChoice = (): boolean =>
    description.choices.length === 1 && !products().some((p) => p.extendable);
  const stepText = (step: 1 | 2 | 3): string =>
    `${port.categoryLabel} · krok ${skipsChoice() ? `${step - 1} z 2` : `${step} z 3`}`;
  const currentProduct = (): ExistingProduct | null =>
    data.draft.existingPrefix === null
      ? null
      : (products().find((p) => p.prefix === data.draft.existingPrefix) ?? null);
  const check = (): ReturnType<typeof validateDraft> =>
    validateDraft(data.draft, {
      unit: description.unit,
      nameProblem: port.nameProblem,
      draftProblem: port.draftProblem,
    });
  const buildPlan = (): AddItemPlan =>
    planAddItem(data.draft, check().values, port.getCatalog(), rules, new Date().toISOString());

  /** Wszystko, co pokazał krok 3 — zapis ma dotyczyć dokładnie tego. */
  const reviewFingerprint = (plan: AddItemPlan): string =>
    JSON.stringify([planFingerprint(plan), port.otherChanges()]);

  function hasTypedData(): boolean {
    const d = data.draft;
    const named = d.existingPrefix === null && d.name.trim() !== "";
    return (
      named ||
      [d.material, d.size, d.price].some((v) => v.trim() !== "") ||
      !d.rows.every(isBlankRow)
    );
  }

  // ── Zamykanie ──────────────────────────────────────────────────────────
  function teardown(): void {
    if (destroyed) return;
    destroyed = true;
    document.removeEventListener("keydown", onEscape, true);
    if (dialog.open) dialog.close();
    dialog.remove();
    onClosed();
  }

  function closeNow(remember: boolean): void {
    if (remember) remembered.set(memoryKey, data);
    else remembered.delete(memoryKey);
    teardown();
    opener.focus();
  }

  function requestClose(): void {
    if (busy || destroyed) return;
    if (keepOnClose) return closeNow(true);
    if (finished || applied || !hasTypedData()) return closeNow(false);
    askBeforeClose();
  }

  function askBeforeClose(): void {
    if (footer.dataset.asking === "1") return;
    footer.dataset.asking = "1";
    const back = button("Wróć do okna", "btn-secondary", () => {
      footer.dataset.asking = "";
      renderFooter();
      title.focus();
    });
    footer.replaceChildren(
      el(
        "p",
        { class: "add-item-question", role: "alert" },
        "Masz niezapisane dane. Zamknąć okno?"
      ),
      back,
      button("Zamknij bez zapisu", "btn-primary", () => closeNow(false))
    );
    back.focus();
  }

  function onEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (footer.dataset.asking === "1") {
      footer.dataset.asking = "";
      renderFooter();
      title.focus();
      return;
    }
    requestClose();
  }

  // ── Szkielet kroków ────────────────────────────────────────────────────
  let renderFooter: () => void = () => {};

  function setView(heading: string, info: string, content: Child[], renderButtons: () => void) {
    title.textContent = heading;
    stepInfo.textContent = info;
    body.replaceChildren(...content.filter((c): c is Node | string => Boolean(c)));
    body.scrollTop = 0;
    footer.dataset.asking = "";
    renderFooter = renderButtons;
    renderButtons();
  }

  function goTo(step: 1 | 2 | 3): void {
    data.step = step;
    showErrors = false;
    nameClash = null;
    consent = false;
    render();
    title.focus();
  }

  function render(): void {
    if (data.step === 1 && skipsChoice()) data.step = 2;
    if (data.step === 1) renderChoice();
    else if (data.step === 2) renderForm();
    else renderReview();
  }

  const plainFormButton = (): HTMLButtonElement | null =>
    port.usePlainForm
      ? button("Zwykły formularz", "btn-secondary add-item-plain", () => {
          const { draft } = data;
          closeNow(false);
          port.usePlainForm?.(draft);
        })
      : null;

  const footerButtons = (...items: Array<HTMLElement | null>): void =>
    footer.replaceChildren(...items.filter((n): n is HTMLElement => n !== null));

  const takeNote = (): HTMLElement | null => {
    const shown = stepNote ? note(stepNote.kind, stepNote.text) : null;
    stepNote = null;
    return shown;
  };

  // ── Krok 1 ─────────────────────────────────────────────────────────────
  function renderChoice(): void {
    const extendable = products().filter((p) => p.extendable);
    const picker = el("select", { id: "add-item-product", class: "add-item-input" });
    for (const p of extendable) picker.append(el("option", { value: p.prefix }, p.name));
    const pickerField = el(
      "div",
      { class: "add-item-field add-item-product" },
      el("label", { for: "add-item-product" }, "Do którego produktu?"),
      picker
    );
    const selectProduct = (): void => {
      const product = extendable.find((p) => p.prefix === picker.value);
      if (!product) return;
      data.draft.existingPrefix = product.prefix;
      data.draft.name = product.name;
      data.draft.scheme = product.scheme;
    };
    const select = (id: string): void => {
      const wasExtend = isExtend();
      data.choiceId = id;
      pickerField.hidden = id !== EXTEND;
      if (id === EXTEND) return selectProduct();
      data.draft.existingPrefix = null;
      data.draft.scheme = currentChoice().calcScheme;
      if (wasExtend) data.draft.name = "";
    };
    if (isExtend() && extendable.length === 0) data.choiceId = description.choices[0].id;
    if (extendable.some((p) => p.prefix === data.draft.existingPrefix)) {
      picker.value = data.draft.existingPrefix!;
    }
    picker.addEventListener("change", selectProduct);

    const option = (id: string, heading: string, help: string): HTMLElement => {
      const input = el("input", {
        type: "radio",
        name: "add-item-choice",
        value: id,
        id: `add-item-choice-${id}`,
        "aria-describedby": `add-item-help-${id}`,
      });
      input.checked = data.choiceId === id;
      input.addEventListener("change", () => select(id));
      return el(
        "label",
        { class: "add-item-choice", for: input.id },
        input,
        el(
          "span",
          {},
          el("strong", {}, heading),
          el("span", { id: `add-item-help-${id}`, class: "add-item-help" }, help)
        )
      );
    };
    const fieldset = el(
      "fieldset",
      { class: "add-item-choices" },
      el("legend", { class: "add-item-sr" }, "Co chcesz dodać?"),
      ...description.choices.map((c) => option(c.id, c.title, c.help)),
      extendable.length > 0 && option(EXTEND, description.extend.title, description.extend.help)
    );
    select(data.choiceId);
    setView("Co chcesz dodać?", stepText(1), [takeNote(), fieldset, pickerField], () =>
      footerButtons(
        plainFormButton(),
        button("Anuluj", "btn-secondary", () => requestClose()),
        button("Dalej", "btn-primary", () => goTo(2))
      )
    );
  }

  // ── Krok 2 ─────────────────────────────────────────────────────────────
  function errorSlot(field: string): HTMLElement {
    return el("span", { id: `add-item-err-${field}`, class: "add-item-error", hidden: true });
  }

  function textInput(field: string, value: string, onInput: (value: string) => void) {
    const input = el("input", {
      type: "text",
      id: `add-item-${field}`,
      class: "add-item-input",
      autocomplete: "off",
      "data-field": field,
    });
    input.value = value;
    input.addEventListener("input", () => {
      onInput(input.value);
      refreshForm();
    });
    return input;
  }

  function showFieldErrors(errors: DraftError[]): void {
    for (const input of body.querySelectorAll<HTMLInputElement>("[data-field]")) {
      const field = input.dataset.field!;
      const error = errors.find((e) => e.field === field);
      const slot = body.querySelector<HTMLElement>(`#add-item-err-${field}`);
      if (!slot) continue;
      slot.textContent = error ? `⚠️ ${error.message}` : "";
      slot.hidden = !error;
      if (error) {
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", slot.id);
      } else {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
      }
    }
  }

  /** Cena sztuki, ostrzeżenia i błędy na żywo — bez przebudowy pól. */
  function refreshForm(): void {
    const result = check();
    const shown = result.ok
      ? []
      : result.errors.filter(
          (e) =>
            showErrors ||
            // Linia wklejona, której nie da się odczytać, jest oznaczona od razu.
            (/^(qty|price)-/.test(e.field) &&
              data.draft.rows[Number(e.field.split("-")[1])]?.qty.trim() !== "" &&
              pastedRows.has(data.draft.rows[Number(e.field.split("-")[1])]))
        );
    showFieldErrors(shown);
    data.draft.rows.forEach((row, index) => {
      const cell = body.querySelector<HTMLElement>(`[data-unit="${index}"]`);
      if (!cell) return;
      const qty = parseQuantityInput(row.qty);
      const price = parsePriceText(row.price);
      cell.textContent =
        (qty.ok &&
          price.ok &&
          formatUnitPriceLine(price.price, qty.qty, forms)?.replace(/^= /, "")) ||
        "—";
    });
    const warnings = body.querySelector<HTMLElement>("#add-item-warnings");
    if (warnings) {
      const texts = describeTierWarnings(
        currentProduct()?.tiers ?? [],
        result.values.tiers,
        description.unit
      );
      const next = texts.join("\n");
      if (warnings.dataset.text !== next) {
        warnings.dataset.text = next;
        warnings.replaceChildren(...texts.map((t) => note("warn", t)));
      }
    }
  }

  const pastedRows = new WeakSet<TableRowInput>();

  function renderRows(tbody: HTMLElement): void {
    const rows = data.draft.rows;
    tbody.replaceChildren(
      ...rows.map((row, index) => {
        const change = (key: "qty" | "price") => (value: string) => {
          row[key] = value;
          row.unreadable = undefined;
        };
        const qty = textInput(`qty-${index}`, row.qty, change("qty"));
        const price = textInput(`price-${index}`, row.price, change("price"));
        if (!namedItems()) qty.inputMode = "numeric";
        price.inputMode = "decimal";
        qty.setAttribute(
          "aria-label",
          `${namedItems() ? "Nazwa pozycji" : "Ilość"}, wiersz ${index + 1}`
        );
        price.setAttribute(
          "aria-label",
          `${choicePriceLabel(currentChoice(), forms)}, wiersz ${index + 1}`
        );
        for (const input of [qty, price]) {
          input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            if (index === rows.length - 1) addRow();
            else focusField(`qty-${index + 1}`);
          });
          input.addEventListener("paste", (event) => {
            const text = event.clipboardData?.getData("text/plain") ?? "";
            if (!looksLikeTable(text)) return;
            event.preventDefault();
            pasteRows(text, index);
          });
        }
        const remove = button("✕", "add-item-row-remove", () => {
          rows.splice(index, 1);
          if (rows.length === 0) rows.push(blankRow());
          renderRows(tbody);
          refreshForm();
          focusField(`qty-${Math.min(index, rows.length - 1)}`);
        });
        remove.setAttribute("aria-label", `Usuń wiersz ${index + 1}`);
        return el(
          "tr",
          {},
          el("td", {}, qty, errorSlot(`qty-${index}`)),
          el("td", {}, price, errorSlot(`price-${index}`)),
          !namedItems() && el("td", { class: "add-item-unit", "data-unit": String(index) }, "—"),
          el("td", { class: "add-item-remove-cell" }, remove)
        );
      })
    );
  }

  function focusField(field: string): void {
    body.querySelector<HTMLElement>(`[data-field="${field}"]`)?.focus();
  }

  function tableMessage(text: string): void {
    const slot = body.querySelector<HTMLElement>("#add-item-paste-info");
    if (slot) slot.replaceChildren(...(text ? [note("info", text)] : []));
  }

  function addRow(): void {
    if (data.draft.rows.length >= MAX_TABLE_ROWS) {
      tableMessage(`Tabela mieści najwyżej ${MAX_TABLE_ROWS} wierszy.`);
      return;
    }
    data.draft.rows.push(blankRow());
    renderRows(body.querySelector<HTMLElement>("#add-item-rows")!);
    refreshForm();
    focusField(`qty-${data.draft.rows.length - 1}`);
  }

  /** Wklejone wiersze wchodzą w miejsce kursora; wpisane wcześniej zostają, puste znikają. */
  function pasteRows(text: string, at: number): void {
    const before = data.draft.rows.slice(0, at).filter((r) => !isBlankRow(r));
    const after = data.draft.rows.slice(at).filter((r) => !isBlankRow(r));
    const result = parsePastedTable(text, MAX_TABLE_ROWS - before.length - after.length);
    result.rows.forEach((r) => pastedRows.add(r));
    data.draft.rows = [...before, ...result.rows, ...after];
    if (data.draft.rows.length === 0) data.draft.rows = blankRows();
    renderRows(body.querySelector<HTMLElement>("#add-item-rows")!);
    refreshForm();
    const parts = [`Wklejono ${countText(result.rows.length, "wiersz", "wiersze", "wierszy")}.`];
    if (result.headerSkipped) parts.push("Pominięto wiersz z nagłówkami.");
    if (result.overLimit > 0) {
      parts.push(
        `Tabela mieści najwyżej ${MAX_TABLE_ROWS} wierszy, nie wklejono ${result.overLimit}.`
      );
    }
    tableMessage(parts.join(" "));
    focusField(`qty-${before.length}`);
  }

  function field(id: string, label: string, input: Node): HTMLElement {
    return el(
      "div",
      { class: "add-item-field" },
      el("label", { for: `add-item-${id}` }, label),
      input,
      errorSlot(id)
    );
  }

  function withSuggestions(key: "material" | "size", input: HTMLInputElement): Node {
    const options = port.suggestions?.[key];
    if (!options?.length) return input;
    input.setAttribute("list", `add-item-list-${key}`);
    const wrap = document.createDocumentFragment();
    wrap.append(
      input,
      el(
        "datalist",
        { id: `add-item-list-${key}` },
        ...options.map((o) => el("option", { value: o.value }, o.label))
      )
    );
    return wrap;
  }

  function existingTiersTable(product: ExistingProduct): HTMLElement {
    if (product.tiers.length === 0) {
      return el("p", { class: "add-item-help" }, "Ten produkt nie ma jeszcze żadnej ceny.");
    }
    return el(
      "div",
      { class: "add-item-existing" },
      el(
        "table",
        { class: "add-item-table" },
        el("caption", {}, "Te ceny już są w cenniku"),
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            el("th", { scope: "col" }, `Ilość (${description.unit})`),
            el("th", { scope: "col" }, "Cena")
          )
        ),
        el(
          "tbody",
          {},
          ...product.tiers.map((t) =>
            el("tr", {}, el("td", {}, String(t.qty)), el("td", {}, formatExactPrice(t.price)))
          )
        )
      )
    );
  }

  function clashPanel(product: ExistingProduct): HTMLElement {
    const canExtend = product.extendable && usesQuantityTable(data.draft.scheme);
    const text = canExtend
      ? "Taki produkt już jest. Dopisać do niego nakłady?"
      : namedItems()
        ? "Taka grupa już jest. Wpisz inną nazwę albo wybierz ją z listy w Ustawieniach i dopisz pozycję."
        : product.scheme === data.draft.scheme
          ? "Taki produkt już jest. Wpisz inną nazwę."
          : "Taki produkt już jest i ma inny sposób liczenia ceny. Wpisz inną nazwę.";
    const rename = button("Zmień nazwę", "btn-secondary", () => {
      nameClash = null;
      renderForm();
      const input = body.querySelector<HTMLInputElement>('[data-field="name"]');
      input?.focus();
      input?.select();
    });
    const extend = button("Dopisz", "btn-primary", () => {
      const d = data.draft;
      const differs =
        (d.material.trim() !== "" && d.material.trim() !== product.material) ||
        (d.size.trim() !== "" && d.size.trim() !== product.size);
      data.choiceId = EXTEND;
      d.existingPrefix = product.prefix;
      d.name = product.name;
      d.material = "";
      d.size = "";
      nameClash = null;
      if (differs) {
        stepNote = {
          kind: "info",
          text: "Materiał i rozmiar zostają jak w istniejącym produkcie.",
        };
      }
      renderForm();
      title.focus();
    });
    return el(
      "div",
      { class: "add-item-clash", role: "alert" },
      el("p", {}, text),
      el("div", { class: "add-item-clash-buttons" }, canExtend && extend, rename)
    );
  }

  function renderForm(): void {
    const { draft } = data;
    const choice = currentChoice();
    const product = currentProduct();
    const content: Child[] = [];
    if (restored) {
      restored = false;
      content.push(note("info", "Przywrócono dane wpisane wcześniej w tym oknie."));
    }
    content.push(takeNote());
    if (nameClash) content.push(clashPanel(nameClash));

    if (product) {
      content.push(
        el("p", { class: "add-item-target" }, "Produkt: ", el("strong", {}, product.name)),
        // D-252 E: kilka materiałów produkt ma wpisane w panelu kart — tu tylko do odczytu.
        product.materials.length > 1 &&
          note(
            "info",
            `Materiały do wyboru: ${product.materials
              .map((m) => [m.material, m.size].filter(Boolean).join(" "))
              .join("; ")}. Zmienisz w „Karty w kalkulatorze”.`
          ),
        existingTiersTable(product)
      );
    } else {
      const name = textInput("name", draft.name, (v) => {
        draft.name = v;
      });
      name.placeholder = description.namePlaceholder;
      const extras = (["material", "size"] as const).flatMap((key) => {
        const label = description.extraFields[key];
        return label
          ? [
              field(
                key,
                label,
                withSuggestions(
                  key,
                  textInput(key, draft[key], (v) => {
                    draft[key] = v;
                  })
                )
              ),
            ]
          : [];
      });
      content.push(
        field("name", namedItems() ? "Nazwa grupy" : "Nazwa produktu", name),
        extras.length > 0 && el("div", { class: "add-item-pair" }, ...extras)
      );
    }

    if (usesQuantityTable(draft.scheme) || namedItems()) {
      const named = namedItems();
      const tbody = el("tbody", { id: "add-item-rows" });
      renderRows(tbody);
      content.push(
        el(
          "table",
          { class: "add-item-table add-item-table--edit" },
          product && el("caption", {}, "Nowe nakłady"),
          el(
            "thead",
            {},
            el(
              "tr",
              {},
              el("th", { scope: "col" }, named ? "Nazwa pozycji" : `Ilość (${description.unit})`),
              el("th", { scope: "col" }, choicePriceLabel(choice, forms)),
              !named && el("th", { scope: "col" }, `Cena ${forms.oneOf}`),
              el("th", { scope: "col" }, el("span", { class: "add-item-sr" }, "Usuń"))
            )
          ),
          tbody
        ),
        el(
          "div",
          { class: "add-item-table-actions" },
          button(named ? "+ Dodaj pozycję" : "+ Dodaj nakład", "btn-secondary", addRow),
          el(
            "span",
            { class: "add-item-help" },
            `Możesz wkleić dwie kolumny z arkusza: ${named ? "nazwę" : "ilość"} i cenę.`
          )
        ),
        el("div", { id: "add-item-paste-info", role: "status" }),
        !named && el("div", { id: "add-item-warnings", role: "status" })
      );
    } else {
      const price = textInput("price", draft.price, (v) => {
        draft.price = v;
      });
      price.inputMode = "decimal";
      content.push(field("price", choicePriceLabel(choice, forms), price));
    }

    setView(product ? "Nowe nakłady" : choice.title, stepText(2), content, () =>
      footerButtons(
        skipsChoice() ? plainFormButton() : null,
        skipsChoice()
          ? button("Anuluj", "btn-secondary", () => requestClose())
          : button("Wstecz", "btn-secondary", () => goTo(1)),
        button("Dalej", "btn-primary", submitForm)
      )
    );
    refreshForm();
  }

  function submitForm(): void {
    if (data.draft.existingPrefix === null) {
      const clash = findProductByName(products(), data.draft.name);
      if (clash) {
        nameClash = clash;
        renderForm();
        body.querySelector<HTMLElement>(".add-item-clash button")?.focus();
        return;
      }
    }
    if (nameClash) {
      nameClash = null;
      renderForm();
    }
    const result = check();
    if (!result.ok) {
      showErrors = true;
      refreshForm();
      body.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    goTo(3);
  }

  // ── Krok 3 ─────────────────────────────────────────────────────────────
  function changesTable(plan: AddItemPlan): HTMLElement {
    const withQty = usesQuantityTable(plan.scheme);
    return el(
      "table",
      { class: "add-item-table" },
      el("caption", { class: "add-item-sr" }, "Ceny do zapisania"),
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el(
            "th",
            { scope: "col" },
            withQty ? "Ilość" : usesNamedItems(plan.scheme) ? "Pozycja" : "Produkt"
          ),
          el("th", { scope: "col" }, withQty ? "Cena" : choicePriceLabel(currentChoice(), forms))
        )
      ),
      el(
        "tbody",
        {},
        ...plan.changes.map((c) =>
          el(
            "tr",
            { class: c.kind === "change" ? "add-item-row--change" : undefined },
            el("td", {}, c.qty === null ? c.definition.label : `${c.qty} ${description.unit}`),
            el("td", {}, describeChange(c))
          )
        )
      )
    );
  }

  function previewBox(plan: AddItemPlan): HTMLElement {
    const output = el("p", { class: "add-item-preview-result", role: "status" });
    const withQty = plan.scheme !== "flat-rate";
    const input = el("input", {
      type: "text",
      inputmode: "numeric",
      id: "add-item-preview-qty",
      class: "add-item-input",
      autocomplete: "off",
    });
    input.value = String(plan.changes[0]?.qty ?? plan.unchanged[0]?.qty ?? 100);
    const refresh = (): void => {
      const qty = withQty ? parseQuantityInput(input.value) : { ok: true as const, qty: 1 };
      const result = qty.ok ? port.preview(plan, qty.qty) : { total: null, note: qty.message };
      output.replaceChildren(
        "Kalkulator pokaże: ",
        el("strong", {}, result.total === null ? "—" : formatExactPrice(result.total)),
        result.note ? note("warn", result.note) : "",
        el("span", { class: "add-item-help" }, "Cena podstawowa, bez dopłat.")
      );
    };
    input.addEventListener("input", refresh);
    refresh();
    return el(
      "section",
      { class: "add-item-preview", "aria-labelledby": "add-item-preview-title" },
      el("h3", { id: "add-item-preview-title" }, "Sprawdź cenę przed zapisem"),
      withQty &&
        el(
          "div",
          { class: "add-item-field add-item-field--short" },
          el("label", { for: "add-item-preview-qty" }, `Ilość (${description.unit})`),
          input
        ),
      output
    );
  }

  function otherChangesBox(): HTMLElement | null {
    const { items, earlierUnsent } = port.otherChanges();
    if (items.length === 0 && !earlierUnsent) return null;
    return el(
      "section",
      { class: "add-item-other" },
      items.length > 0 && note("warn", "Razem z tym zapiszą się Twoje inne niezapisane zmiany:"),
      items.length > 0 && el("ul", {}, ...items.map((text) => el("li", {}, text))),
      earlierUnsent &&
        note("warn", "Zapiszą się też wcześniejsze zmiany, których arkusz jeszcze nie dostał.")
    );
  }

  function renderReview(): void {
    if (!check().ok) return goTo(2);
    const plan = buildPlan();
    const shown = reviewFingerprint(plan);
    const hasChanged = plan.changes.some((c) => c.kind === "change");
    const reasonId = "add-item-save-reason";

    const consentInput = el("input", { type: "checkbox", id: "add-item-consent" });
    consentInput.checked = consent;
    const warnings = usesQuantityTable(plan.scheme)
      ? describeTierWarnings(currentProduct()?.tiers ?? [], check().values.tiers, description.unit)
      : [];

    const saveBtn = button("Zapisz w cenniku", "btn-success", () => void submit(shown));
    saveBtn.setAttribute("aria-describedby", reasonId);
    const reason = el("p", { id: reasonId, class: "add-item-reason", role: "status" });
    const refreshSave = (): void => {
      const text =
        plan.taken.length > 0
          ? describeTakenKey(plan.taken[0], plan.productName)
          : plan.changes.length === 0
            ? "Nie ma czego zapisać: te ceny już są w cenniku."
            : hasChanged && !consent
              ? "Zaznacz zgodę na zmianę istniejących cen."
              : "";
      reason.textContent = text;
      saveBtn.disabled = text !== "";
    };
    consentInput.addEventListener("change", () => {
      consent = consentInput.checked;
      refreshSave();
    });

    setView(
      "Sprawdź i zapisz",
      stepText(3),
      [
        takeNote(),
        el(
          "p",
          { class: "add-item-target" },
          usesNamedItems(plan.scheme) ? "Grupa: " : "Produkt: ",
          el("strong", {}, plan.productName)
        ),
        note("info", port.describePlacement(data.draft)),
        ...plan.taken.map((t) => note("error", describeTakenKey(t, plan.productName))),
        el("p", { class: "add-item-counts" }, describePlanCounts(plan)),
        plan.changes.length > 0 && changesTable(plan),
        plan.unchanged.length > 0 &&
          el(
            "p",
            { class: "add-item-help" },
            `Bez zmian, bo cena jest ta sama: ${plan.unchanged
              .map((t) => `${t.qty} ${description.unit}`)
              .join(", ")}`
          ),
        ...warnings.map((text) => note("warn", text)),
        plan.siblings.length > 0 &&
          note(
            "warn",
            "Pozostałe nakłady tego produktu dostaną ten sam sposób liczenia, materiał i rozmiar. Ich ceny się nie zmienią."
          ),
        hasChanged &&
          plan.taken.length === 0 &&
          el(
            "label",
            { class: "add-item-consent", for: "add-item-consent" },
            consentInput,
            "Tak, zmień te ceny"
          ),
        !usesNamedItems(plan.scheme) && previewBox(plan),
        otherChangesBox(),
      ],
      () => {
        refreshSave();
        footer.replaceChildren(
          reason,
          button("Wstecz", "btn-secondary", () => goTo(2)),
          saveBtn
        );
      }
    );
  }

  // ── Zapis ──────────────────────────────────────────────────────────────
  function renderSaving(): void {
    closeBtn.disabled = true;
    setView(
      "Zapisuję…",
      port.categoryLabel,
      [el("p", { role: "status" }, "To potrwa kilka sekund. Nie zamykaj okna.")],
      () => {
        const wait = button("Zapisuję…", "btn-success", () => {});
        wait.disabled = true;
        footer.replaceChildren(wait);
      }
    );
    title.focus();
  }

  function backToReview(kind: "warn" | "error", text: string): void {
    stepNote = { kind, text };
    consent = false;
    data.step = 3;
    render();
    title.focus();
  }

  /** Produkt zniknął z cennika (np. usunięty na drugiej karcie) — nakłady zostają w tabeli. */
  function productGone(): void {
    stepNote = {
      kind: "warn",
      text: "Tego produktu nie ma już w cenniku. Wybierz jeszcze raz, co chcesz dodać.",
    };
    data.draft.existingPrefix = null;
    data.draft.name = "";
    data.choiceId = currentChoice().id;
    data.draft.scheme = currentChoice().calcScheme;
    goTo(1);
  }

  async function submit(shown: string): Promise<void> {
    if (busy || applied) return;
    busy = true;
    renderSaving();
    try {
      if (port.isSaving()) {
        return backToReview("warn", "Trwa już zapis cennika. Spróbuj ponownie za chwilę.");
      }
      const newer = await port.isSheetNewer();
      if (destroyed) return;
      if (newer) {
        keepOnClose = true;
        return backToReview(
          "error",
          "Arkusz ma nowszą wersję cennika. Zamknij okno, użyj „Pobierz ceny z arkusza” i otwórz je ponownie. Wpisane dane zostaną."
        );
      }
      if (data.draft.existingPrefix !== null && !currentProduct()) return productGone();
      const fresh = buildPlan();
      if (reviewFingerprint(fresh) !== shown) {
        return backToReview(
          "warn",
          "Cennik zmienił się w międzyczasie. Sprawdź listę jeszcze raz."
        );
      }
      const result = port.apply(fresh);
      if (!result.ok) return backToReview("error", result.message);
      applied = fresh;
      keepOnClose = false;
      await runSave();
    } finally {
      busy = false;
      closeBtn.disabled = false;
    }
  }

  async function runSave(): Promise<void> {
    let outcome: AddItemSaveOutcome;
    try {
      outcome = await port.save();
    } catch (error) {
      console.error("Zapis cennika z okna nie powiódł się:", error);
      outcome = { status: "niezsynchronizowane", message: "" };
    }
    if (destroyed) return;
    renderOutcome(outcome, applied!);
  }

  async function retry(): Promise<void> {
    if (busy || !applied) return;
    const { prices } = port.getCatalog();
    if (applied.changes.some((c) => prices[c.key] !== c.price)) {
      // Cennik podmieniono w tle (np. pobrany z arkusza na drugiej karcie): sam zapis
      // zgłosiłby sukces bez tych cen, więc listę trzeba pokazać i zatwierdzić od nowa.
      applied = null;
      if (data.draft.existingPrefix !== null && !currentProduct()) return productGone();
      return backToReview("warn", "Cennik zmienił się w międzyczasie. Sprawdź listę jeszcze raz.");
    }
    busy = true;
    renderSaving();
    try {
      await runSave();
    } finally {
      busy = false;
      closeBtn.disabled = false;
    }
  }

  function renderOutcome(outcome: AddItemSaveOutcome, plan: AddItemPlan): void {
    if (outcome.status === "brak-sesji") return closeNow(false);
    if (outcome.status === "ok") {
      finished = true;
      remembered.delete(memoryKey);
      const count = countText(plan.changes.length, "cena", "ceny", "cen");
      setView(
        "Zapisane",
        port.categoryLabel,
        [
          el(
            "p",
            { class: "add-item-success", role: "status" },
            `✓ Zapisane. ${count} w ${port.categoryLabel}.`
          ),
          outcome.warning ? note("warn", outcome.warning) : null,
        ],
        () =>
          footer.replaceChildren(
            button("Dodaj następną", "btn-secondary", restart),
            button("Zobacz w kalkulatorze", "btn-primary", () => {
              closeNow(false);
              port.openCalculator();
            })
          )
      );
    } else if (outcome.status === "konflikt") {
      keepOnClose = true;
      setView(
        "Nie zapisano w arkuszu",
        port.categoryLabel,
        [
          note("error", outcome.message),
          el("p", { class: "add-item-target" }, "Wpisano: ", el("strong", {}, plan.productName)),
          changesTable(plan),
          el(
            "p",
            { class: "add-item-help" },
            "Po pobraniu cen z arkusza otwórz to okno ponownie. Wpisane dane zostaną."
          ),
        ],
        () => footer.replaceChildren(button("Zamknij", "btn-primary", () => requestClose()))
      );
    } else {
      setView(
        "Jeszcze nie w arkuszu",
        port.categoryLabel,
        [
          note(
            "warn",
            outcome.status === "zablokowane"
              ? outcome.message
              : "Zapisane na tym komputerze, jeszcze nie w arkuszu."
          ),
          outcome.status === "niezsynchronizowane"
            ? el(
                "p",
                { class: "add-item-help" },
                [outcome.message, "Spróbuj teraz albo później przyciskiem „Zapisz cennik”."]
                  .filter(Boolean)
                  .join(" ")
              )
            : null,
        ],
        () =>
          footer.replaceChildren(
            button("Zamknij", "btn-secondary", () => requestClose()),
            button("Spróbuj ponownie", "btn-primary", () => void retry())
          )
      );
    }
    title.focus();
  }

  function restart(): void {
    applied = null;
    finished = false;
    keepOnClose = false;
    data = {
      step: 1,
      choiceId: description.choices[0].id,
      draft: {
        scheme: description.choices[0].calcScheme,
        existingPrefix: null,
        name: "",
        material: "",
        size: "",
        rows: blankRows(),
        price: "",
      },
    };
    goTo(1);
  }

  // ── Start ──────────────────────────────────────────────────────────────
  const earlier = remembered.get(memoryKey);
  if (earlier) {
    remembered.delete(memoryKey);
    data = { ...earlier, step: 2 };
    restored = true;
    // Produkt mógł zniknąć po pobraniu cennika z arkusza — wtedy to znów nowy produkt.
    if (data.draft.existingPrefix !== null && !currentProduct()) {
      data.draft.existingPrefix = null;
      data.choiceId =
        currentChoice().id === EXTEND ? description.choices[0].id : currentChoice().id;
    }
  }

  let pressedOnBackdrop = false;
  dialog.addEventListener("mousedown", (event) => {
    pressedOnBackdrop = event.target === dialog;
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog && pressedOnBackdrop) requestClose();
  });
  dialog.addEventListener("cancel", (event) => event.preventDefault());
  document.addEventListener("keydown", onEscape, true);
  document.body.append(dialog);
  dialog.showModal();
  render();
  title.focus();

  return {
    destroy: () => {
      if (destroyed) return;
      if (keepOnClose || (!applied && hasTypedData())) remembered.set(memoryKey, data);
      else remembered.delete(memoryKey);
      teardown();
    },
  };
}
