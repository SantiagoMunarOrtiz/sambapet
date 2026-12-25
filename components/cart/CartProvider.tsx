"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addToCartAction,
  getCartAction,
  removeLineAction,
  updateLineAction,
} from "@/app/actions/cart";
import { trackAddToCart } from "@/components/layout/ShopifyAnalytics";
import { EMPTY_CART, type Cart, type CartLine } from "@/lib/shopify/types";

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
  const subtotal = lines.reduce(
    (s, l) => s + Number(l.merchandise.price.amount) * l.quantity,
    0,
  );
  const currencyCode = base.cost.subtotalAmount.currencyCode || "COP";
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

/**
 * CartProvider without `useOptimistic` inside async `startTransition` to completely
 * prevent React 19 Error #441 on rapid quantity updates (`-/+`) or line removals.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [isOpen, setIsOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cartRef = useRef<Cart>(EMPTY_CART);
  const mutationSeqRef = useRef(0);

  const commitCart = useCallback((next: Cart) => {
    cartRef.current = next;
    setCart(next);
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      getCartAction()
        .then((c) => {
          if (active && mutationSeqRef.current === 0) {
            commitCart(c);
          }
        })
        .catch(() => undefined);
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [commitCart]);

  const addItem = useCallback(
    async (merchandiseId: string, quantity = 1): Promise<boolean> => {
      setError(null);
      const seq = ++mutationSeqRef.current;
      setPendingCount((n) => n + 1);
      try {
        const next = await addToCartAction(merchandiseId, quantity);
        if (seq === mutationSeqRef.current) {
          commitCart(next);
        }
        setIsOpen(true);
        trackAddToCart(next, merchandiseId, quantity);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo agregar al carrito.");
        return false;
      } finally {
        setPendingCount((n) => Math.max(0, n - 1));
      }
    },
    [commitCart],
  );

  const removeItem = useCallback(
    (lineId: string) => {
      setError(null);
      const previous = cartRef.current;
      const optimistic = recalc(
        previous.lines.filter((l) => l.id !== lineId),
        previous,
      );
      commitCart(optimistic);

      const seq = ++mutationSeqRef.current;
      setPendingCount((n) => n + 1);
      void removeLineAction(lineId)
        .then((next) => {
          if (seq === mutationSeqRef.current) {
            commitCart(next);
          }
        })
        .catch((e) => {
          commitCart(previous);
          setError(e instanceof Error ? e.message : "No se pudo eliminar el producto.");
        })
        .finally(() => {
          setPendingCount((n) => Math.max(0, n - 1));
        });
    },
    [commitCart],
  );

  const updateItem = useCallback(
    (lineId: string, quantity: number) => {
      if (quantity <= 0) {
        removeItem(lineId);
        return;
      }
      setError(null);
      const previous = cartRef.current;
      const optimistic = recalc(
        previous.lines.map((l) =>
          l.id === lineId
            ? {
                ...l,
                quantity,
                cost: {
                  totalAmount: {
                    amount: String(Number(l.merchandise.price.amount) * quantity),
                    currencyCode: l.merchandise.price.currencyCode,
                  },
                },
              }
            : l,
        ),
        previous,
      );
      commitCart(optimistic);

      const seq = ++mutationSeqRef.current;
      setPendingCount((n) => n + 1);
      void updateLineAction(lineId, quantity)
        .then((next) => {
          if (seq === mutationSeqRef.current) {
            commitCart(next);
          }
        })
        .catch((e) => {
          commitCart(previous);
          setError(e instanceof Error ? e.message : "No se pudo actualizar la cantidad.");
        })
        .finally(() => {
          setPendingCount((n) => Math.max(0, n - 1));
        });
    },
    [commitCart, removeItem],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      isOpen,
      isPending: pendingCount > 0,
      error,
      open: () => setIsOpen(true),
      close: () => setIsOpen(false),
      addItem,
      updateItem,
      removeItem,
    }),
    [cart, isOpen, pendingCount, error, addItem, updateItem, removeItem],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
