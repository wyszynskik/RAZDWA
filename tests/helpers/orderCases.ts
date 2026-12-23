import type { CartItem, CustomerData } from "../../src/core/types";
import { buildOrderExportPayload } from "../../src/services/orderExportService";
import type { OrderExportPayload } from "../../src/services/orderExportService";

export const customer: CustomerData & { notes?: string } = {
  name: "Jan Kowalski",
  email: "jan@example.com",
  phone: "600123456",
  priority: "Normalny",
};

export function item(over: Partial<CartItem>): CartItem {
  return {
    id: "x",
    category: "Bannery",
    name: "Banner",
    quantity: 1,
    unit: "m2",
    unitPrice: 10,
    isExpress: false,
    totalPrice: 10,
    optionsHint: "",
    payload: {},
    ...over,
  } as CartItem;
}

export function payloadFor(
  items: CartItem[],
  opts: { adjustmentPercent?: number; total?: number } = {}
): OrderExportPayload {
  const p = buildOrderExportPayload(items, customer);
  p.requestId = "req-test-1";
  if (opts.total !== undefined) p.summary.total = opts.total;
  if (opts.adjustmentPercent) {
    p.summary.adjustmentPercent = opts.adjustmentPercent;
    p.summary.total = p.summary.total * (1 + opts.adjustmentPercent / 100);
  }
  return p;
}
