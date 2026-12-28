import { describe, it, expect } from "vitest";
import { fixIntroServiceName, quoteIntroligatornia } from "../src/categories/laminowanie";

describe("Introligatornia: nazwy usług (D-255, C1)", () => {
  it("naprawia zepsute litery, nie zmienia poprawnych nazw", () => {
    expect(fixIntroServiceName("CiÄ™cie na gilotynie")).toBe("Cięcie na gilotynie");
    expect(fixIntroServiceName("CiÄ™cie rÄ™czne (trymer)")).toBe("Cięcie ręczne (trymer)");
    expect(fixIntroServiceName("Dziurkowanie powyĹĽej 20 kartek")).toBe(
      "Dziurkowanie powyżej 20 kartek"
    );
    expect(fixIntroServiceName("Zszywanie kartek")).toBe("Zszywanie kartek");
  });

  it("serviceName z wyceny (koszyk/PDF/zamówienie) ma poprawne litery", () => {
    expect(
      quoteIntroligatornia({ serviceId: "gilotyna", qty: 100, express: false }).serviceName
    ).toBe("Cięcie na gilotynie");
  });
});
