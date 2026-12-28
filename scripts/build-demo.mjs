// Buduje dist-demo/ — samodzielną, statyczną wersję demo dla fikcyjnej drukarni:
// bez adresu arkusza, bez analityki, logo i cennika Raz Dwa.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { demoHtml, readDemoJson } from "./demo-prices.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist-demo");
const NAME = "Drukarnia Przykładowa";

rmSync(out, { recursive: true, force: true });
cpSync(join(root, "docs"), out, {
  recursive: true,
  filter: (src) =>
    !/([\\/]profilowe|favicon\.ico|DOKUMENT_ODBIOROWY_KARTA\.html|docs[\\/]data|[\\/]assets[\\/]app\.js(\.map)?)$/.test(
      src
    ),
});

// Aplikacja dociąga w przeglądarce tylko ten plik z docs/data; reszta cen jest w app.js.
mkdirSync(join(out, "data", "normalized"), { recursive: true });
const cadUpload = join("data", "normalized", "cad-upload.json");
writeFileSync(join(out, cadUpload), JSON.stringify(readDemoJson(join(root, "docs", cadUpload))));

for (const file of readdirSync(join(out, "categories"))) {
  const path = join(out, "categories", file);
  writeFileSync(
    path,
    demoHtml(file, readFileSync(path, "utf8")).replace("Cennik Studio Raz Dwa", "Cennik")
  );
}

function replaceOnce(text, pattern, value) {
  if (!pattern.test(text)) throw new Error(`build-demo: brak ${pattern} w docs/index.html`);
  return text.replace(pattern, () => value);
}

const indexPath = join(out, "index.html");
let html = readFileSync(indexPath, "utf8");
html = replaceOnce(html, /<!-- Google tag[\s\S]*?gtag\('config'[\s\S]*?<\/script>/, "");
html = replaceOnce(
  html,
  /<meta http-equiv="Content-Security-Policy"[^>]*>/,
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'">
  <meta name="robots" content="noindex, nofollow">`
);
html = html.replace(/\s*<meta (property="og:|name="twitter:)[^>]*>/g, "");
html = html.replace(/\s*<link rel="(icon|apple-touch-icon)"[^>]*>/g, "");
html = replaceOnce(
  html,
  /<title>[^<]*<\/title>/,
  `<title>Nakład – demo kalkulatora dla drukarni</title>
  <link rel="icon" href="icon.svg" type="image/svg+xml">
  <style>#globalExpressSummary { color: #475569 !important; }</style>`
);
html = replaceOnce(
  html,
  /<meta name="description"[^>]*>/,
  `<meta name="description" content="Wersja demonstracyjna Nakładu z fikcyjnym cennikiem.">`
);
html = replaceOnce(html, /<a href="https:\/\/www\.viperprint\.pl[\s\S]*?<\/a>/, "");
// Protokół odbioru wdrożenia u Raz Dwa — nie jest częścią kalkulatora.
html = replaceOnce(html, /<a href="DOKUMENT_ODBIOROWY_KARTA\.html"[\s\S]*?<\/a>/, "");
html = replaceOnce(html, /Kalkulator Studio Druku Raz Dwa/, `Kalkulator · ${NAME}`);
html = replaceOnce(
  html,
  /<div class="wrap">/,
  `<div role="region" aria-label="Informacja o wersji demo" style="padding:8px 16px;text-align:center;font-size:14px;line-height:1.4;background:#fef3c7;color:#451a03;">Wersja demo. Drukarnia i ceny są fikcyjne, a zamówienia nigdzie nie trafiają. Ceny zmienisz w <a href="#/ustawienia" style="color:inherit;font-weight:700;">Ustawieniach</a>.</div>
  <div class="wrap">`
);
html = replaceOnce(html, /<div class="left-col">/, '<div class="left-col" role="main">');
html = replaceOnce(
  html,
  /<div class="right-col">/,
  '<div class="right-col" role="region" aria-label="Podsumowanie zamówienia">'
);
writeFileSync(indexPath, html);

writeFileSync(
  join(out, "icon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#09003C"/><path d="M20 46V18h6l12 17V18h6v28h-6L26 29v17z" fill="#fff"/></svg>`
);
writeFileSync(
  join(out, "manifest.json"),
  JSON.stringify({
    name: "Nakład – demo",
    short_name: "Nakład demo",
    start_url: "./index.html",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#09003C",
    icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml" }],
  })
);

execFileSync(process.execPath, [join(root, "scripts", "build.mjs")], {
  cwd: root,
  stdio: "inherit",
  env: {
    ...process.env,
    // Pusty ciąg nie wystarczy: build.mjs dociąga brakujące zmienne z .env.
    RAZDWA_SKIP_DOTENV: "1",
    GOOGLE_APPS_SCRIPT_URL: "",
    RAZDWA_ENV: "demo",
    RAZDWA_CLIENT_ID: "demo",
    RAZDWA_BUILD_OUTFILE: join(out, "assets", "app.js"),
  },
});

const leaks = [];
function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) scan(path);
    else if (/\.(js|html|json|css|txt)$/.test(entry.name)) {
      const text = readFileSync(path, "utf8");
      if (
        /macros\/s\/|Studio Druku|G-0C4E5ZCWLM|googletagmanager|viperprint|DOKUMENT_ODBIOROWY/i.test(
          text
        )
      )
        leaks.push(path);
    }
  }
}
scan(out);
if (leaks.length > 0) {
  console.error(`build-demo: ślady danych Raz Dwa w:\n${leaks.join("\n")}`);
  process.exit(1);
}
console.log(`Demo gotowe: ${out}`);
