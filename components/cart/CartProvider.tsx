"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { addToCartAction, getCartAction, removeLineAction, updateLineAction } from "@/app/actions/cart";
import { EMPTY_CART, type Cart, type CartLine } from "@/lib/shopify/types";
import { trackAddToCart } from "@/components/layout/ShopifyAnalytics";

type OptimisticAction =
  | { type: "add"; quantity: number }
  | { type: "update"; lineId: string; quantity: number }
  | { type: "remove"; lineId: string };

type CartContextValue = {
  cart: Cart;
  isOpen: boolean;
  isPending: boolean;
  error: string | null;
  open: () => void;
  close: () => void;
  addItem: (merchandiseId: string, quantity?: number) => Promise<boolean>;
  updateItem: (lineId: string, quantity: number) => void;
  removeItem: (lineId: string) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

function recalc(lines: CartLine[], base: Cart): Cart {
  const subtotal = lines.reduce((s, l) => s + Number(l.merchandise.price.amount) * l.quantity, 0);
  const currencyCode = base.cost.subtotalAmount.currencyCode;
  return {
    ...base,
    lines,
    totalQuantity: lines.reduce((s, l) => s + l.quantity, 0),
    cost: {
      subtotalAmount: { amount: String(subtotal), currencyCode },
      totalAmount: { amount: String(subtotal), currencyCode },
    },
  };
}

function reducer(state: Cart, action: OptimisticAction): Cart {
  switch (action.type) {
    case "add":
      return { ...state, totalQuantity: state.totalQuantity + action.quantity };
    case "update":
      return recalc(
        state.lines.map((l) =>
          l.id === action.lineId
            ? {
                ...l,
                quantity: action.quantity,
                cost: {
                  totalAmount: {
                    amount: String(Number(l.merchandise.price.amount) * action.quantity),
                    currencyCode: l.merchandise.price.currencyCode,
                  },
                },
              }
            : l,
        ),
        state,
      );
    case "remove":
      return recalc(state.lines.filter((l) => l.id !== action.lineId), state);
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [optimisticCart, applyOptimistic] = useOptimistic(cart, reducer);
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Load the persisted cart after hydration completes so the static shell stays cacheable
  // and never mutates during React's selective hydration pass.
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      getCartAction()
        .then((c) => {
          if (active) setCart(c);
        })
        .catch(() => undefined);
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, []);

  const addItem = useCallback(
    (merchandiseId: string, quantity = 1) =>
      new Promise<boolean>((resolve) => {
        setError(null);
        startTransition(async () => {
          applyOptimistic({ type: "add", quantity });
          try {
            const next = await addToCartAction(merchandiseId, quantity);
            setCart(next);
            setIsOpen(true);
            trackAddToCart(next, merchandiseId, quantity);
            resolve(true);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Could not add to cart.");
            resolve(false);
          }
        });
      }),
    [applyOptimistic],
  );

  const updateItem = useCallback(
    (lineId: string, quantity: number) => {
      startTransition(async () => {
        applyOptimistic(quantity <= 0 ? { type: "remove", lineId } : { type: "update", lineId, quantity });
        try {
          setCart(await updateLineAction(lineId, quantity));
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not update cart.");
        }
      });
    },
    [applyOptimistic],
  );

  const removeItem = useCallback(
    (lineId: string) => {
      startTransition(async () => {
        applyOptimistic({ type: "remove", lineId });
        try {
          setCart(await removeLineAction(lineId));
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not remove item.");
        }
      });
    },
    [applyOptimistic],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart: optimisticCart,
      isOpen,
      isPending,
      error,
      open: () => setIsOpen(true),
      close: () => setIsOpen(false),
      addItem,
      updateItem,
      removeItem,
    }),
    [optimisticCart, isOpen, isPending, error, addItem, updateItem, removeItem],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
