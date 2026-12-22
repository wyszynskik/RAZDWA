import { describe, it, expect } from "vitest";
import {
  getAutoPriceLabel,
  isLegacyAutoLabel,
  resolveDisplayLabel,
  resolvePriceLabelFor,
} from "../src/ui/views/ustawienia";

const STARA_OCZKOWANIE = "Dopłata za oczkowanie (cena za oczko)";
const raw = (key: string) => key.replace(/-/g, " ");

// Po jednym nowym (niefabrycznym) progu na rodzinę z audytu (D-240).
const NOWE_PROGI: Array<[string, string]> = [
  ["banner-powlekany-51-100", "Banner powlekany (standardowy) – 51–100 m²"],
  ["banner-blockout-101+", "Banner blockout (nieprzeźroczysty) – 101+ m²"],
  ["druk-bw-a4-1001-2000", "Druk czarno-biały A4 – 1 001–2 000 szt."],
  ["druk-kolor-a3-1001-2000", "Druk kolor A3 – 1 001–2 000 szt."],
  ["folia-szroniona-wydruk-51-80", "Folia szroniona wydruk – 51–80 m²"],
  ["folia-szroniona-oklejanie-21+", "Folia szroniona oklejanie – 21+ m²"],
  ["folia-szroniona-owv-wydruk-41-60", "Folia OWV wydruk – 41–60 m²"],
  ["folia-szroniona-owv-oklejanie-21-30", "Folia OWV oklejanie – 21–30 m²"],
  ["laminowanie-a4-201-300", "Laminowanie A4 – 201–300 szt."],
  [
    "laminowanie-bindowanie-plastik-201-300-21-100",
    "BINDOWANIE PLASTIK • 201–300 szt. • 21–100 kartek",
  ],
  ["plakaty-duzy-canon-a4-200-kreda-200-250", "Plakaty duży Canon A4 200g – 250 szt."],
  ["rollup-100x200-11-20", "Roll-up 100×200 cm – 11–20 szt."],
  ["skan-auto-100-199", "Skanowanie automatyczne – 100–199 stron"],
  ["skan-reczne-5-9", "Skanowanie ręczne – 5–9 stron"],
  ["solwent-150g-41-60", "Solwent 150g półmat – 41–60 m²"],
  ["solwent-115g-20-30", "Solwent 115g matowy – 20–30 m²"],
  ["solwent-200g-41+", "Solwent 200g połysk – 41+ m²"],
  ["solwent-blockout-200g-41-60", "Plakat blockout 200g – 41–60 m²"],
  ["vouchery-40-jed", "KREDA (cena bazowa) – jednostronne, 40 szt."],
  ["vouchery-40-dwu", "KREDA (cena bazowa) – dwustronne, 40 szt."],
];

describe("getAutoPriceLabel — nowy próg w serii z faktu 2 (D-240)", () => {
  for (const [key, expected] of NOWE_PROGI) {
    it(`${key} → ${expected}`, () => {
      expect(getAutoPriceLabel(key)).toBe(expected);
    });
  }

  it("seria nierozpoznana albo końcówka nie jest progiem → zachowanie jak dziś", () => {
    expect(getAutoPriceLabel("banner-powlekany-abc")).toBe("banner powlekany abc");
    expect(getAutoPriceLabel("solwent-999g-1-3")).toBe("solwent 999g 1 3");
    expect(getAutoPriceLabel("laminowanie-a4-dwustronne")).toBe("laminowanie a4 dwustronne");
  });

  it("fabryczne etykiety bez zmian", () => {
    expect(getAutoPriceLabel("solwent-150g-41+")).toBe("Solwent 150g półmat – 41+ m²");
    expect(getAutoPriceLabel("druk-bw-a4-1000-4999")).toBe(
      "Druk czarno-biały A4 – 1 000–4 999 szt."
    );
  });
});

describe("oczkowanie liczone za m² (D-240)", () => {
  it("etykieta automatyczna mówi o m²", () => {
    expect(getAutoPriceLabel("banner-oczkowanie")).toBe("Dopłata za oczkowanie (zł/m²)");
  });

  it("stara zapisana etykieta w customPriceLabels → świeże auto", () => {
    expect(resolvePriceLabelFor("banner-oczkowanie", STARA_OCZKOWANIE)).toBe(
      "Dopłata za oczkowanie (zł/m²)"
    );
  });

  it("stara etykieta w variant.label → świeże auto przy wyświetlaniu", () => {
    expect(
      resolveDisplayLabel(STARA_OCZKOWANIE, "Dopłata za oczkowanie (zł/m²)", "banner-oczkowanie")
    ).toBe("Dopłata za oczkowanie (zł/m²)");
  });

  it("ręczna etykieta „Oczka gratis” bez zmian", () => {
    expect(resolvePriceLabelFor("banner-oczkowanie", "Oczka gratis")).toBe("Oczka gratis");
    expect(resolveDisplayLabel("Oczka gratis", "x", "banner-oczkowanie")).toBe("Oczka gratis");
  });
});

describe("isLegacyAutoLabel", () => {
  it("surowy klucz rodziny z faktu 2 to stara auto-etykieta", () => {
    for (const [key] of NOWE_PROGI) expect(isLegacyAutoLabel(key, raw(key))).toBe(true);
  });

  it("zachowuje dwie dotychczasowe reguły", () => {
    expect(isLegacyAutoLabel("modifier-dyn-abc", "modifier dyn abc")).toBe(true);
    expect(isLegacyAutoLabel("canvas-unframed-80x50-1+", "canvas unframed 80x50 1+")).toBe(true);
  });

  it("stary tekst oczkowania tylko dla banner-oczkowanie", () => {
    expect(isLegacyAutoLabel("banner-oczkowanie", STARA_OCZKOWANIE)).toBe(true);
    expect(isLegacyAutoLabel("inny-klucz", STARA_OCZKOWANIE)).toBe(false);
  });

  it("ręczna etykieta podobna do klucza, ale nie identyczna → nietykalna", () => {
    expect(isLegacyAutoLabel("solwent-150g-41-60", "solwent 150g 41 60 ")).toBe(false);
    expect(isLegacyAutoLabel("solwent-150g-41-60", "Solwent 150g 41 60")).toBe(false);
    expect(isLegacyAutoLabel("vouchery-40-jed", "Mój voucher")).toBe(false);
    expect(
      isLegacyAutoLabel("banner-oczkowanie", "Dopłata za oczkowanie (cena za oczko) ekstra")
    ).toBe(false);
  });

  it("klucz spoza rodzin: surowy tekst nie jest uznany za auto", () => {
    expect(isLegacyAutoLabel("cos-innego-1-2", "cos innego 1 2")).toBe(false);
  });

  it("resolvePriceLabelFor: surowy zapisany klucz → czytelne auto; ręczna zostaje", () => {
    expect(resolvePriceLabelFor("solwent-150g-41-60", "solwent 150g 41 60")).toBe(
      "Solwent 150g półmat – 41–60 m²"
    );
    expect(resolvePriceLabelFor("solwent-150g-41-60", "Mój próg")).toBe("Mój próg");
    expect(resolvePriceLabelFor("solwent-150g-41-60", "solwent 150g 41 60 !")).toBe(
      "solwent 150g 41 60 !"
    );
  });
});
