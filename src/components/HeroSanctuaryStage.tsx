"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

interface HeroSanctuaryStageProps {
  className?: string;
  children: React.ReactNode;
}

/**
 * Full-bleed dual-mood Sanctuary Photo backdrop and Rich tonal scrim
 * with lightweight CSS-variable pointer depth for fine pointers.
 */
export function HeroSanctuaryStage({ className = "", children }: HeroSanctuaryStageProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const rafRef = useRef<number | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function resetDepth() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = sectionRef.current;
    if (!el) return;
    el.style.setProperty("--hero-tilt-x", "0deg");
    el.style.setProperty("--hero-tilt-y", "0deg");
    el.style.setProperty("--hero-px", "0px");
    el.style.setProperty("--hero-py", "0px");
  }

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
    if (
      typeof window !== "undefined" &&
      (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        !window.matchMedia("(hover: hover) and (pointer: fine)").matches)
    ) {
      return;
    }

    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    if (rafRef.current !== null) return;

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = sectionRef.current;
      const pos = pointerPosRef.current;
      if (!el || !pos) return;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const nx = Math.max(-1, Math.min(1, ((pos.x - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((pos.y - rect.top) / rect.height) * 2 - 1));

      el.style.setProperty("--hero-tilt-x", `${(nx * 2.2).toFixed(2)}deg`);
      el.style.setProperty("--hero-tilt-y", `${(-ny * 2.0).toFixed(2)}deg`);
      el.style.setProperty("--hero-px", `${(nx * 14).toFixed(1)}px`);
      el.style.setProperty("--hero-py", `${(ny * 10).toFixed(1)}px`);
    });
  }

  return (
    <section
      id="download"
      ref={sectionRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetDepth}
      className={`hero-sanctuary-section ${className}`}
    >
      <div className="hero-sanctuary-backdrop" aria-hidden="true">
        <div className="hero-sanctuary-glow" />
        <div className="hero-sanctuary-photo-layer">
          <div className="hero-sanctuary-layer-dark absolute inset-0">
            <Image
              src="/hero/sanctuary-dark.jpg"
              alt=""
              fill
              sizes="100vw"
              preload
              fetchPriority="high"
              className="hero-sanctuary-img"
            />
          </div>
          <div className="hero-sanctuary-layer-light absolute inset-0">
            <Image
              src="/hero/sanctuary-light.jpg"
              alt=""
              fill
              sizes="100vw"
              loading="eager"
              className="hero-sanctuary-img"
            />
          </div>
        </div>
        <div className="hero-sanctuary-scrim" />
      </div>

      <div className="relative z-10">{children}</div>
    </section>
  );
}
