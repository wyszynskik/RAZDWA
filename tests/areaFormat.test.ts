import { describe, it, expect } from "vitest";
import { formatAreaM2 } from "../src/core/areaFormat";
import { findCustomerLengthError } from "../src/core/customerValidation";

describe("formatAreaM2 (D-244)", () => {
  it("przecinek, bez zer na końcu, do 6 miejsc", () => {
    expect(formatAreaM2((470 * 500) / 1_000_000)).toBe("0,235");
    expect(formatAreaM2((300 * 20) / 1_000_000)).toBe("0,006");
    expect(formatAreaM2((500 * 500) / 1_000_000)).toBe("0,25");
    expect(formatAreaM2(2)).toBe("2");
    expect(formatAreaM2(1.5)).toBe("1,5");
    expect(formatAreaM2(0.258741)).toBe("0,258741");
    expect(formatAreaM2(0.1 + 0.2)).toBe("0,3");
  });
  it("wartości nieprawidłowe nie dają NaN", () => {
    expect(formatAreaM2(NaN)).toBe("0");
    expect(formatAreaM2(-1)).toBe("0");
  });
});

describe("findCustomerLengthError (D-244)", () => {
  const ok = { name: "Jan Kowalski", company: "", email: "a@b.pl", addedBy: "Adam", notes: "" };
  it("brak błędu w granicach serwera", () => {
    expect(findCustomerLengthError(ok)).toBeNull();
    expect(
      findCustomerLengthError({ ...ok, notes: "x".repeat(900), company: "x".repeat(120) })
    ).toBeNull();
  });
  it("imię lub nazwisko > 80, firma > 120, uwagi > 900, kto dodał > 80", () => {
    expect(findCustomerLengthError({ ...ok, name: `Jan ${"k".repeat(81)}` })?.fieldId).toBe(
      "custName"
    );
    expect(findCustomerLengthError({ ...ok, company: "x".repeat(121) })?.fieldId).toBe(
      "custCompany"
    );
    expect(findCustomerLengthError({ ...ok, notes: "x".repeat(901) })?.fieldId).toBe("custNotes");
    expect(findCustomerLengthError({ ...ok, addedBy: "x".repeat(81) })?.fieldId).toBe(
      "custAddedBy"
    );
  });
});
