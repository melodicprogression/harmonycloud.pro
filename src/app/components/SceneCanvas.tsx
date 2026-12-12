"use client";

import { useEffect, useRef } from "react";

/** One WebGL canvas shared by the landing page's note anchors. */
export function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const root = document.documentElement;
    let cancelled = false;
    let scene: { dispose(): void } | undefined;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    (async () => {
      try {
        const { GlassNoteScene, loadNoteGeometry } = await import("@/scene/GlassNoteScene");
        const geometry = await loadNoteGeometry();
        if (cancelled) {
          geometry.dispose();
          return;
        }
        scene = new GlassNoteScene(canvas, geometry, { reducedMotion });
        root.dataset.scene = "ready";
      } catch (error) {
        console.error("Glass note scene unavailable:", error);
        if (!cancelled) root.dataset.scene = "fallback";
      }
    })();

    return () => {
      cancelled = true;
      scene?.dispose();
      delete root.dataset.scene;
    };
  }, []);

  return (
    <div className="scene-track" aria-hidden="true">
      <canvas ref={canvasRef} className="scene-canvas" />
    </div>
  );
}
