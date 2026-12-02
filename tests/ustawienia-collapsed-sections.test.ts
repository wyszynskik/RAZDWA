import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Porządek UI Ustawień (Zadanie H, p.1): kreatory „Dodaj …" oraz sekcja „Kopia
 * zapasowa i konserwacja" startują ZWINIĘTE. Markup budowany jest inline w
 * mount(), więc zamiast montować cały widok (brak jsdom w środowisku node)
 * pilnujemy go na poziomie źródła — dopisanie atrybutu `open` cofa zwinięcie.
 */

const source = readFileSync(resolve(process.cwd(), "src/ui/views/ustawienia.ts"), "utf8");

const collapsedGroupIds = [
  "add-material-group",
  "add-cad-format-group",
  "add-surcharge-group",
  "add-bulk-paper-group",
];

function detailsTagFor(id: string): string {
  const match = source.match(new RegExp(`<details[^>]*id="${id}"[^>]*>`));
  if (!match) throw new Error(`Brak <details id="${id}"> w szablonie`);
  return match[0];
}

describe("Ustawienia — sekcje domyślnie zwinięte", () => {
  it.each(collapsedGroupIds)("%s nie ma atrybutu open (zwinięte)", (id) => {
    const tag = detailsTagFor(id);
    expect(tag).toContain("settings-add-group");
    expect(/\bopen\b/.test(tag)).toBe(false);
  });

  it("Kopia zapasowa i konserwacja to zwinięty details ze stylem summary", () => {
    expect(source).toContain('<details class="settings-add-group settings-backup-group">');
    // Summary w tym samym stylu co pozostałe kreatory.
    const backupBlock = source.slice(
      source.indexOf('<details class="settings-add-group settings-backup-group">')
    );
    const summaryStart = backupBlock.indexOf("<summary");
    const summaryTag = backupBlock.slice(summaryStart, backupBlock.indexOf(">", summaryStart) + 1);
    expect(summaryTag).toContain("settings-wizard-header--collapsible");
    // Brak atrybutu open na tym <details>.
    const openingTag = backupBlock.slice(0, backupBlock.indexOf(">") + 1);
    expect(/\bopen\b/.test(openingTag)).toBe(false);
  });
});
