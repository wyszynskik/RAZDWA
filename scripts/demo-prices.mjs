// Fikcyjny cennik dla publicznego demo. Ceny powstają z cennika bazowego przez
// jedną funkcję kwoty, więc ta sama stawka zapisana w kilku miejscach (prices.json,
// data/, tabele w HTML) dostaje wszędzie tę samą nową wartość, a progi nakładowe
// zachowują kolejność.
import { readFileSync } from "node:fs";

const NOT_A_PRICE = new Set([
  "from",
  "to",
  "min",
  "max",
  "qty",
  "minQty",
  "maxQty",
  "width",
  "height",
  "w",
  "l",
  "length",
  "tolerance",
  "value",
  "factor",
  "satin",
  "express",
  "surcharge_factor",
  "bulkDiscount",
  "bulkDiscountThreshold",
  "minimumM2",
  "banner-oczkowanie",
]);

export function demoPrice(price) {
  if (!Number.isFinite(price) || price <= 0) return price;
  const raw = 1.22 * price ** 1.01;
  const step = raw < 1 ? 0.01 : raw < 20 ? 0.1 : raw < 200 ? 1 : 5;
  return Number((Math.round(raw / step) * step).toFixed(2));
}

function isPriceKey(key) {
  return !NOT_A_PRICE.has(key) && !/(^|-)modifier-/.test(key);
}

export function demoText(text) {
  return text.replace(/(\d+(?:[.,]\d{1,2})?)(\s?zł)/g, (match, amount, unit) => {
    const value = demoPrice(Number(amount.replace(",", ".")));
    if (!value) return match;
    const digits = /[.,]/.test(amount) || !Number.isInteger(value) ? 2 : 0;
    return `${value.toFixed(digits).replace(".", amount.includes(".") ? "." : ",")}${unit}`;
  });
}

export function demoData(node, key = "") {
  if (Array.isArray(node)) return node.map((item) => demoData(item, key));
  if (node && typeof node === "object") {
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, demoData(v, k)]));
  }
  if (typeof node === "number") return isPriceKey(key) ? demoPrice(node) : node;
  if (typeof node === "string" && key === "note") return demoText(node);
  return node;
}

export function readDemoJson(path) {
  const data = demoData(JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, "")));
  // „Zamówienia zewnętrzne” to odnośnik do dostawcy Raz Dwa, nie funkcja programu.
  return Array.isArray(data) ? data.filter((item) => item.id !== "zamowienia-zewnetrzne") : data;
}

export function demoPricesPlugin() {
  return {
    name: "demo-prices",
    setup(build) {
      build.onLoad(
        { filter: /[\\/](prices|categories|normalized[\\/][^\\/]+)\.json$/ },
        (args) => ({
          contents: JSON.stringify(readDemoJson(args.path)),
          loader: "json",
        })
      );
      build.onLoad({ filter: /[\\/]core[\\/]external-links\.ts$/ }, () => ({
        contents: 'export const VIPERPRINT_URL = "#/";',
        loader: "ts",
      }));
      // Tabela Dużego Canona żyje w kodzie, a nie w JSON.
      build.onLoad({ filter: /[\\/]src[\\/]categories[\\/]plakaty\.ts$/ }, (args) => ({
        contents: readFileSync(args.path, "utf8").replace(
          /(qty: \d+, price: )(\d+(?:\.\d+)?)/g,
          (_, head, price) => head + demoPrice(Number(price))
        ),
        loader: "ts",
      }));
    },
  };
}
