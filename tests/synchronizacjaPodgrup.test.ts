/**
 * D-252 G: nazwa i kolejność produktu zmienione na jednym komputerze docierają na drugi,
 * ale nie nadpisują niezapisanej zmiany lokalnej. Dotyczy tylko kategorii z opisem.
 */
import { describe, expect, it } from "vitest";
import {
  mergeRemoteSubgroupsIntoRegistry,
  mergeVariantSubgroupsIntoRegistry,
  variantsToSubgroupRegistry,
  type PriceSubgroupsMap,
  type VariantDefinition,
} from "../src/services/priceService";

const NOW = "2026-01-02T00:00:00.000Z";

function variant(
  categoryId: string,
  prefix: string,
  label: string,
  order: number | undefined,
  key = `${prefix}100`
): VariantDefinition {
  return {
    key,
    categoryId,
    subcategoryPrefix: prefix,
    subgroupLabel: label,
    label: key,
    legend: "",
    visibleInSettings: true,
    visibleInCalculator: true,
    sortOrder: 0,
    createdAt: NOW,
    updatedAt: NOW,
    calcScheme: "interpolated",
    subgroupSortOrder: order,
  };
}

const described = new Set(["offset"]);

/** Komputer B zna już oba produkty z jednej wersji arkusza. */
const localVariants = [
  variant("offset", "offset-a-", "Teczki A4", 0),
  variant("offset", "offset-b-", "Ulotki", 1),
  variant("druk", "druk-a-", "Papier", 0),
];
const localRegistry = (): PriceSubgroupsMap =>
  mergeVariantSubgroupsIntoRegistry({}, localVariants) as PriceSubgroupsMap;

/** Komputer A zmienił nazwę i kolejność, zapisał, arkusz ma nowe warianty. */
const remoteVariants = [
  variant("offset", "offset-a-", "Teczki A4 duże", 1),
  variant("offset", "offset-b-", "Ulotki", 0),
  variant("druk", "druk-a-", "Papier nowy", 5),
];

describe("synchronizacja nazwy i kolejności podgrup (D-252 G)", () => {
  it("dziś: zwykłe scalenie nie nadpisuje wpisu, który już jest (fakt 2)", () => {
    const merged = mergeVariantSubgroupsIntoRegistry(localRegistry(), remoteVariants);
    expect(merged.offset["offset-a-"].label).toBe("Teczki A4");
    expect(merged.offset["offset-a-"].sortOrder).toBe(0);
  });
  it("kategoria z opisem: nazwa i kolejność z arkusza wygrywają", () => {
    const merged = mergeRemoteSubgroupsIntoRegistry(localRegistry(), remoteVariants, {
      categoryIds: described,
      localVariants,
    });
    expect(merged.offset["offset-a-"]).toEqual({ label: "Teczki A4 duże", sortOrder: 1 });
    expect(merged.offset["offset-b-"]).toEqual({ label: "Ulotki", sortOrder: 0 });
  });
  it("inna kategoria: zachowanie bez zmian", () => {
    const merged = mergeRemoteSubgroupsIntoRegistry(localRegistry(), remoteVariants, {
      categoryIds: described,
      localVariants,
    });
    expect(merged.druk["druk-a-"]).toEqual({ label: "Papier", sortOrder: 0 });
  });
  it("niezapisana zmiana lokalna tej podgrupy zostaje", () => {
    const registry = localRegistry();
    registry.offset["offset-a-"] = { label: "Moja nazwa", sortOrder: 4 };
    const merged = mergeRemoteSubgroupsIntoRegistry(registry, remoteVariants, {
      categoryIds: described,
      localVariants,
    });
    expect(merged.offset["offset-a-"]).toEqual({ label: "Moja nazwa", sortOrder: 4 });
    // Inna podgrupa bez lokalnej zmiany dostaje wartość z arkusza.
    expect(merged.offset["offset-b-"].sortOrder).toBe(0);
  });
  it("lokalne niezapisane zmiany (dirty): rejestr zostaje, jak dotąd", () => {
    const registry = localRegistry();
    const merged = mergeRemoteSubgroupsIntoRegistry(registry, remoteVariants, {
      categoryIds: described,
      localVariants,
      localDirty: true,
    });
    expect(merged).toEqual(mergeVariantSubgroupsIntoRegistry(registry, remoteVariants));
  });
  it("arkusz bez poprawnej wartości nie zeruje lokalnej", () => {
    const noOrder = [variant("offset", "offset-a-", "", undefined)];
    const merged = mergeRemoteSubgroupsIntoRegistry(localRegistry(), noOrder, {
      categoryIds: described,
      localVariants,
    });
    expect(merged.offset["offset-a-"]).toEqual({ label: "Teczki A4", sortOrder: 0 });
  });
  it("pusta podgrupa lokalna zostaje, nowa z arkusza jest dopisana", () => {
    const registry = localRegistry();
    registry.offset["offset-pusta-"] = { label: "Pusta", sortOrder: 7 };
    const merged = mergeRemoteSubgroupsIntoRegistry(
      registry,
      [...remoteVariants, variant("offset", "offset-c-", "Nowa", 2)],
      { categoryIds: described, localVariants }
    );
    expect(merged.offset["offset-pusta-"]).toEqual({ label: "Pusta", sortOrder: 7 });
    expect(merged.offset["offset-c-"]).toEqual({ label: "Nowa", sortOrder: 2 });
  });
  it("bez kategorii z opisem = dokładnie jak mergeVariantSubgroupsIntoRegistry", () => {
    const registry = localRegistry();
    expect(
      mergeRemoteSubgroupsIntoRegistry(registry, remoteVariants, {
        categoryIds: new Set(),
        localVariants,
      })
    ).toEqual(mergeVariantSubgroupsIntoRegistry(registry, remoteVariants));
    expect(variantsToSubgroupRegistry(remoteVariants).offset["offset-a-"].sortOrder).toBe(1);
  });
});
