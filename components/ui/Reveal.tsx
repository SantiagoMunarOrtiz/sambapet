"use client";

import { useRef, type ElementType, type ReactNode, type ComponentPropsWithoutRef } from "react";
import { EASE, gsap, prefersReducedMotion, useGSAP } from "@/lib/animation/gsap";

type RevealProps<T extends ElementType> = {
  as?: T;
  children: ReactNode;
  /** Stagger direct children marked with [data-reveal] instead of the wrapper. */
  stagger?: number;
  y?: number;
  delay?: number;
  className?: string;
} & Omit<ComponentPropsWithoutRef<T>, "as" | "children" | "className">;

/**
 * Scroll reveal wrapper: opacity + small vertical translate, once.
 * Elements with [data-reveal] inside are animated; if none, the wrapper itself is.
 * Respects prefers-reduced-motion (content stays visible, no animation).
 */
export function Reveal<T extends ElementType = "div">({
  as,
  children,
  stagger = 0.08,
  y = 28,
  delay = 0,
  className,
  ...rest
}: RevealProps<T>) {
  const Tag = (as ?? "div") as ElementType;
  const ref = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const root = ref.current;
      if (!root) return;
      const children = root.querySelectorAll<HTMLElement>("[data-reveal]");
      const targets: HTMLElement[] = children.length ? Array.from(children) : [root];

      if (prefersReducedMotion()) {
        gsap.set(targets, { opacity: 1, y: 0 });
        return;
      }

      gsap.fromTo(
        targets,
        { opacity: 0, y },
        {
          opacity: 1,
          y: 0,
          duration: 1.1,
          delay,
          ease: EASE.out,
          stagger,
          scrollTrigger: { trigger: root, start: "top 82%", once: true },
        },
      );
    },
    { scope: ref },
  );

  return (
    <Tag ref={ref} className={className} {...rest}>
      {children}
    </Tag>
  );
}
