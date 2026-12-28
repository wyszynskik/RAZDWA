export const APP_ENV = (process.env.RAZDWA_ENV ?? "dev") as "dev" | "staging" | "client" | "demo";
/** Publiczne demo sprzedażowe: fikcyjny cennik, zero połączeń z arkuszem, panel cen bez PIN-u. */
export const IS_DEMO: boolean = APP_ENV === "demo";
export const CLIENT_ID: string = process.env.RAZDWA_CLIENT_ID ?? "";
export const GAS_URL: string = process.env.GOOGLE_APPS_SCRIPT_URL ?? "";
