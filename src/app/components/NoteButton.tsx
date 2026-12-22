"use client";

import { player } from "@/stage/player";

/** Places the chrome note on the stage and plays the next chord when struck. */
export function NoteButton({ place }: { place: "hero" | "window" | "finale" }) {
  return (
    <button
      type="button"
      className={`note note-${place}`}
      data-note
      aria-label="Play the next chord"
      onClick={(event) => {
        // Keyboard clicks carry no position.
        const aimed = event.detail > 0;
        player.play(undefined, aimed ? { x: event.clientX, y: event.clientY } : undefined);
      }}
    />
  );
}
