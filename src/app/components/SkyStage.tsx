"use client";

import { useEffect, useRef } from "react";
import { chords, skyVars } from "@/lib/chords";
import { player } from "@/stage/player";
import { Stage } from "@/stage/Stage";

/** The fixed sky behind the page. Falls back to a CSS gradient without WebGL. */
export function SkyStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = document.documentElement;
    let stage: Stage | undefined;
    let mounted = true;
    const fail = (error: unknown) => {
      console.error("Sky unavailable:", error);
      if (mounted) root.dataset.stage = "failed";
    };
    try {
      stage = new Stage(canvasRef.current!, {
        still: matchMedia("(prefers-reduced-motion: reduce)").matches,
        page: getComputedStyle(root).getPropertyValue("--page").trim(),
      });
      stage.start().then(() => {
        if (mounted) root.dataset.stage = "ready";
      }, fail);
    } catch (error) {
      fail(error);
    }
    const unsubscribe = player.subscribe(() => {
      const vars = skyVars(chords[player.get().index].sky);
      for (const [name, color] of Object.entries(vars)) document.body.style.setProperty(name, color);
    });
    return () => {
      mounted = false;
      unsubscribe();
      stage?.dispose();
      player.pause();
      delete root.dataset.stage;
    };
  }, []);

  return (
    <div className="sky" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
