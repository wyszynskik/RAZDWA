export interface CustomerFormData {
  name: string;
  email: string;
  phone: string;
  nip?: string;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function normalizePhoneDigits(phone: string): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length > 9 && digits.startsWith("48")) {
    return digits.slice(2);
  }
  return digits;
}

export function isValidPhone(phone: string): boolean {
  return normalizePhoneDigits(phone).length === 9;
}

export function validateCustomerForm(data: CustomerFormData): string | null {
  if (!data.name.trim()) return "Podaj imię i nazwisko klienta.";
  if (data.name.trim().length < 2) return "Imię i nazwisko musi mieć min. 2 znaki.";
  if (!data.email.trim()) return "Podaj adres e-mail klienta.";
  if (!isValidEmail(data.email.trim())) return "Nieprawidłowy format e-mail.";
  if (!data.phone.trim()) return "Podaj numer telefonu klienta.";
  if (!isValidPhone(data.phone))
    return "Numer telefonu musi mieć 9 cyfr (krajowy, opcjonalnie z prefiksem +48).";
  if (data.nip) {
    const nipDigits = data.nip.replace(/\D/g, "");
    if (nipDigits.length !== 10) return "NIP musi zawierać 10 cyfr";
  }
  return null;
}

// D-244: limity serwera (gas/Code.gs, _validateOrderPayload) dla pól klienta. Uwagi 900, nie 1000 —
// aplikacja dopisuje do nich notatkę o rabacie/narzucie.
export const CUSTOMER_FIELD_LIMITS = {
  namePart: 80,
  company: 120,
  email: 120,
  addedBy: 80,
  notes: 900,
} as const;

export function validateNameLength(name: string): string | null {
  const [first = "", ...rest] = String(name ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .split(" ");
  if (
    first.length > CUSTOMER_FIELD_LIMITS.namePart ||
    rest.join(" ").length > CUSTOMER_FIELD_LIMITS.namePart
  )
    return `Imię lub nazwisko może mieć maks. ${CUSTOMER_FIELD_LIMITS.namePart} znaków`;
  return null;
}

export function validateFieldLength(value: string, max: number, label: string): string | null {
  return String(value ?? "").trim().length > max ? `${label}: maks. ${max} znaków` : null;
}

export interface CustomerLengthError {
  fieldId: "custName" | "custCompany" | "custEmail" | "custAddedBy" | "custNotes";
  message: string;
}

export function findCustomerLengthError(d: {
  name: string;
  company: string;
  email: string;
  addedBy: string;
  notes: string;
}): CustomerLengthError | null {
  const checks: Array<[CustomerLengthError["fieldId"], string | null]> = [
    ["custName", validateNameLength(d.name)],
    ["custCompany", validateFieldLength(d.company, CUSTOMER_FIELD_LIMITS.company, "Firma")],
    ["custEmail", validateFieldLength(d.email, CUSTOMER_FIELD_LIMITS.email, "E-mail")],
    ["custAddedBy", validateFieldLength(d.addedBy, CUSTOMER_FIELD_LIMITS.addedBy, "Kto dodał")],
    ["custNotes", validateFieldLength(d.notes, CUSTOMER_FIELD_LIMITS.notes, "Uwagi")],
  ];
  for (const [fieldId, message] of checks) if (message) return { fieldId, message };
  return null;
}
