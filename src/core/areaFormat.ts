/**
 * Dokładna powierzchnia w m² do opisów i wysyłki zamówień (D-244).
 * Przecinek, bez zer na końcu, do 6 miejsc (wymiary w pełnych mm dają
 * najwyżej 6 miejsc po przecinku, więc nic nie ginie). Brak zaokrąglania
 * do 0,1 czy 2 miejsc oraz śmieci typu 0,23500000000000001.
 */
export function formatAreaM2(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0";
  const rounded = Number(value.toFixed(6));
  return String(rounded).replace(".", ",");
}
