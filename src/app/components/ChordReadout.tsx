"use client";

import { chords } from "@/lib/chords";
import { player, usePlayer } from "@/stage/player";
import { ChordName } from "./ChordName";

const TRAIL = 4;

/** The transport: play or pause, the current chord, and the ones before it. */
export function ChordReadout({ hint }: { hint: string }) {
  const { heard, playing } = usePlayer();
  const trail = heard.slice(-TRAIL).reverse();

  return (
    <div className="readout">
      <button
        type="button"
        className="transport"
        onClick={player.toggle}
        aria-label={playing ? "Pause the progression" : "Play a progression"}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 4.8v14.4L19.5 12z" />}
        </svg>
      </button>
      {trail.length ? (
        <ol className="trail" aria-label="Chords played, newest first">
          {trail.map(({ id, index }) => (
            <li key={id}>
              <ChordName chord={chords[index]} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">
          {hint}
          <span>or press play to hear a progression</span>
        </p>
      )}
    </div>
  );
}
