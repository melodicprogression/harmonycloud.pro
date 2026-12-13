"use client";

import type { PointerEvent, ReactNode } from "react";

/** Tracks the pointer over child `.glass` cards so CSS can paint a spotlight at --mx/--my. */
export function Spotlight({ className, children }: { className?: string; children: ReactNode }) {
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const card = (event.target as HTMLElement).closest<HTMLElement>(".glass");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    card.style.setProperty("--my", `${event.clientY - rect.top}px`);
  }
  return (
    <div className={className} onPointerMove={onPointerMove}>
      {children}
    </div>
  );
}
