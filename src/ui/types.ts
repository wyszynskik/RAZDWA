import { CartItem } from "../core/types";
import type { CartGate } from "../core/priceMinimum";

export interface ViewContext {
  cart: {
    /** D-242: drugi argument wymagany — bramka minimalnej ceny usługi (nie trafia do CartItem). */
    addItem: (item: CartItem, gate: CartGate) => void;
  };
  addToBasket: (
    item: { category: string; price: number; description: string },
    gate: CartGate
  ) => void;
  expressMode: boolean;
  updateLastCalculated: (price: number, hint?: string) => void;
  on?: (event: string, callback: (data?: any) => void) => void;
  emit?: (event: string, data?: any) => void;
  showToast?: (msg: string, type?: string) => void;
}

export interface View {
  id: string;
  name: string;
  mount: (container: HTMLElement, ctx: ViewContext) => void | Promise<void>;
  initLogic?: (container: HTMLElement, ctx: ViewContext) => void;
  unmount?: () => void;
}
