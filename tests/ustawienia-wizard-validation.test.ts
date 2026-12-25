import { describe, it, expect } from "vitest";
import {
  parsePriceInput,
  computeAddDisabledReason,
  isExactSubgroupDuplicate,
  buildKeyPreviewState,
} from "../src/ui/views/ustawienia";

describe("parsePriceInput (Etap 1b, krok 6 / P6)", () => {
  it("puste pole = do uzupełnienia, zapis null", () => {
    expect(parsePriceInput("")).toEqual({ value: null, state: "do-uzupelnienia" });
    expect(parsePriceInput("   ")).toEqual({ value: null, state: "do-uzupelnienia" });
  });

  it("0 i 0,00 = do uzupełnienia, zapis 0 (nie null)", () => {
    expect(parsePriceInput("0")).toEqual({ value: 0, state: "do-uzupelnienia" });
    expect(parsePriceInput("0,00")).toEqual({ value: 0, state: "do-uzupelnienia" });
    expect(parsePriceInput("0.00")).toEqual({ value: 0, state: "do-uzupelnienia" });
  });

  it("liczba dodatnia = ok, przecinek i kropka równoważne", () => {
    expect(parsePriceInput("12,50")).toEqual({ value: 12.5, state: "ok" });
    expect(parsePriceInput("12.50")).toEqual({ value: 12.5, state: "ok" });
    expect(parsePriceInput("  45  ")).toEqual({ value: 45, state: "ok" });
  });

  it("liczba ujemna = błąd (bez cichej zamiany na null)", () => {
    expect(parsePriceInput("-5")).toEqual({ value: null, state: "blad" });
    expect(parsePriceInput("-0,01")).toEqual({ value: null, state: "blad" });
  });

  it("wartość nieliczbowa = błąd", () => {
    expect(parsePriceInput("abc")).toEqual({ value: null, state: "blad" });
    expect(parsePriceInput("12zł")).toEqual({ value: null, state: "blad" });
    expect(parsePriceInput("1.2.3")).toEqual({ value: null, state: "blad" });
  });
});

describe("computeAddDisabledReason (Etap 1b, R3 / D-106)", () => {
  const valid = {
    guardReason: null,
    mode: "qty" as const,
    isCustomSubgroup: false,
    categoryId: "zaproszenia",
    subgroupNameRaw: "",
    duplicateSubgroup: false,
    qtyRaw: "100",
    labelRaw: "",
    priceState: "ok" as const,
  };

  it("komplet poprawnych pól = brak powodu (przycisk aktywny)", () => {
    expect(computeAddDisabledReason(valid)).toBeNull();
  });

  it("cena do uzupełnienia NIE blokuje", () => {
    expect(computeAddDisabledReason({ ...valid, priceState: "do-uzupelnienia" })).toBeNull();
  });

  it("tryb ilościowy: brak/niepoprawna ilość blokuje", () => {
    expect(computeAddDisabledReason({ ...valid, qtyRaw: "" })).toMatch(/Ilość/);
    expect(computeAddDisabledReason({ ...valid, qtyRaw: "12a" })).toMatch(/poprawną ilość/);
  });

  it("tryb nazwowy: brak nazwy wariantu blokuje", () => {
    const name = { ...valid, mode: "name" as const, qtyRaw: "" };
    expect(computeAddDisabledReason({ ...name, labelRaw: "" })).toMatch(/Nazwa wariantu/);
    expect(computeAddDisabledReason({ ...name, labelRaw: "Teczka A4" })).toBeNull();
  });

  it("błąd ceny blokuje z komunikatem o cenie", () => {
    expect(computeAddDisabledReason({ ...valid, priceState: "blad" })).toMatch(/Cena/);
  });

  it("nowa podgrupa bez nazwy / dokładny duplikat blokuje", () => {
    const custom = { ...valid, isCustomSubgroup: true };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "" })).toMatch(/podgrup/i);
    expect(
      computeAddDisabledReason({ ...custom, subgroupNameRaw: "Folia", duplicateSubgroup: true })
    ).toMatch(/już istnieje/);
  });

  it("nazwa podgrupy bez liter/cyfr po slugify blokuje (pusty segment)", () => {
    const custom = { ...valid, isCustomSubgroup: true };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "!!!" })).toMatch(
      /literę lub cyfrę/
    );
  });

  it("nazwa podgrupy zaczynająca się od nazwy kategorii blokuje zdublowany prefiks (incydent zaproszenia-zaproszenia-...)", () => {
    const custom = { ...valid, isCustomSubgroup: true, categoryId: "zaproszenia" };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "Zaproszenia Kreda 350g" })).toBe(
      "Nazwa nie może zaczynać się od „Zaproszenia”. Wpisz samą nazwę produktu, np. „Ulotki A4”."
    );
  });

  it("nazwa podgrupy niepowiązana z kategorią nie blokuje (przy reszcie pól poprawnych)", () => {
    const custom = { ...valid, isCustomSubgroup: true, categoryId: "zaproszenia" };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "Kreda 350g" })).toBeNull();
  });

  it("nazwa podgrupy 'Eko A4' w kategorii 'dyplomy' blokuje kolizję z prefiksem kategorii 'dyplomy-eko'", () => {
    const custom = { ...valid, isCustomSubgroup: true, categoryId: "dyplomy" };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "Eko A4" })).toMatch(
      /nie może zaczynać się od nazwy innej kategorii/
    );
  });

  it("nazwa 'canon'/'satyn' w 'plakaty-a4-a3' blokuje z komunikatem do natywnej pozycji Dużego Canonu (D-208/D-210)", () => {
    const custom = { ...valid, isCustomSubgroup: true, categoryId: "plakaty-a4-a3" };
    expect(
      computeAddDisabledReason({
        ...custom,
        subgroupNameRaw: "Duży Canon A4 200g -> satyna 200g",
      })
    ).toMatch(/Duży Canon/);
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "Plakaty eko A3" })).toBeNull();
  });

  it("nazwa 'satyna' w INNEJ kategorii niż 'plakaty-a4-a3' nie blokuje", () => {
    const custom = { ...valid, isCustomSubgroup: true, categoryId: "plakaty-wf" };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "Satyna 300g" })).toBeNull();
  });

  it("nazwa podgrupy 'Format B5' w kategorii 'dyplomy-eko' (własna kategoria) nie blokuje", () => {
    const custom = { ...valid, isCustomSubgroup: true, categoryId: "dyplomy-eko" };
    expect(computeAddDisabledReason({ ...custom, subgroupNameRaw: "Format B5" })).toBeNull();
  });

  it("strażnik 1a ma pierwszeństwo — Wlepki zablokowane niezależnie od wypełnienia pól", () => {
    const guard = "Ta kategoria dodaje materiały przez «Nowy materiał».";
    // Wszystkie pola poprawne, a mimo to przycisk zablokowany powodem strażnika.
    expect(
      computeAddDisabledReason({
        ...valid,
        guardReason: guard,
        qtyRaw: "500",
        labelRaw: "cokolwiek",
        priceState: "ok",
      })
    ).toBe(guard);
  });
});

describe("isExactSubgroupDuplicate (Etap 1b, R6 / D-106)", () => {
  const options = [
    { value: "__custom_prefix__", label: "Nowa, niezależna podkategoria…" },
    { value: "wlepki-folia-blyszczaca-", label: "Folia błyszcząca" },
    { value: "wlepki-folia-matowa-", label: "Folia matowa" },
  ];

  it("ignoruje wielkość liter, spacje i znaki diakrytyczne", () => {
    expect(isExactSubgroupDuplicate("Folia Błyszcząca", options)).toBe(true);
    expect(isExactSubgroupDuplicate("  folia   blyszczaca ", options)).toBe(true);
    expect(isExactSubgroupDuplicate("FOLIA BŁYSZCZĄCA", options)).toBe(true);
  });

  it("nowa, niepowtarzalna nazwa nie jest duplikatem", () => {
    expect(isExactSubgroupDuplicate("Folia holograficzna", options)).toBe(false);
    expect(isExactSubgroupDuplicate("", options)).toBe(false);
  });

  it("opcja „Nowa, niezależna podkategoria…” nie jest brana za duplikat", () => {
    expect(isExactSubgroupDuplicate("Nowa niezależna podkategoria", options)).toBe(false);
  });

  it("zakres kategorii wynika z listy opcji (inna kategoria = inna lista)", () => {
    const innaKategoria = [{ value: "banner-standard-", label: "Standard" }];
    expect(isExactSubgroupDuplicate("Folia błyszcząca", innaKategoria)).toBe(false);
  });
});

describe("buildKeyPreviewState (Etap 1b, R7)", () => {
  it("tryb ilościowy: brak ilości = brak w podglądzie", () => {
    expect(
      buildKeyPreviewState({
        mode: "qty",
        isCustomSubgroup: false,
        subgroupNameRaw: "",
        qtyRaw: "",
        labelRaw: "",
      }).missing
    ).toEqual(["Ilość"]);
  });

  it("tryb nazwowy: brak nazwy wariantu = brak w podglądzie", () => {
    expect(
      buildKeyPreviewState({
        mode: "name",
        isCustomSubgroup: false,
        subgroupNameRaw: "",
        qtyRaw: "",
        labelRaw: "",
      }).missing
    ).toEqual(["Nazwa wariantu"]);
  });

  it("nowa podgrupa bez nazwy dokłada brak nazwy podgrupy", () => {
    expect(
      buildKeyPreviewState({
        mode: "qty",
        isCustomSubgroup: true,
        subgroupNameRaw: "",
        qtyRaw: "100",
        labelRaw: "",
      }).missing
    ).toEqual(["Nazwa podgrupy"]);
  });

  it("komplet pól = pusta lista braków (klucz można zbudować)", () => {
    expect(
      buildKeyPreviewState({
        mode: "qty",
        isCustomSubgroup: true,
        subgroupNameRaw: "Folia",
        qtyRaw: "100",
        labelRaw: "",
      }).missing
    ).toEqual([]);
  });

  it("cena nie należy do braków (pusta/0 = do uzupełnienia, nie blokada klucza)", () => {
    // Brak pola ceny w sygnaturze — dowód, że klucz powstaje niezależnie od ceny.
    const state = buildKeyPreviewState({
      mode: "name",
      isCustomSubgroup: false,
      subgroupNameRaw: "",
      qtyRaw: "",
      labelRaw: "Teczka A4",
    });
    expect(state.missing).toEqual([]);
  });
});
