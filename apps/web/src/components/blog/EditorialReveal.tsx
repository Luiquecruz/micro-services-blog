"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

interface EditorialRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

export function EditorialReveal({
  children,
  className = "",
  delayMs = 0,
}: EditorialRevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [revealState, setRevealState] = useState<"ready" | "pending" | "visible">(
    "ready",
  );

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced) {
      return;
    }

    const rect = element.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 0.94) {
      return;
    }

    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (!cancelled) {
        setRevealState("pending");
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealState("visible");
            observer.disconnect();
            break;
          }
        }
      },
      {
        rootMargin: "0px 0px -6% 0px",
        threshold: 0.08,
      },
    );

    observer.observe(element);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const cappedDelay = Math.min(240, Math.max(0, delayMs));
  const style =
    cappedDelay > 0
      ? ({ "--reveal-delay": `${cappedDelay}ms` } as CSSProperties)
      : undefined;

  return (
    <div
      ref={ref}
      data-reveal={revealState}
      style={style}
      className={`editorial-reveal ${className}`.trim()}
    >
      {children}
    </div>
  );
}
