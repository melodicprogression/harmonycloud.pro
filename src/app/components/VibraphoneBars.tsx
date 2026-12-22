"use client";

import { chordName, chords, skyVars } from "@/lib/chords";
import { player, usePlayer } from "@/stage/player";
import { ChordName } from "./ChordName";

/** Twelve metal bars, one per chord, each reflecting its own sky. */
export function VibraphoneBars() {
  const { heard } = usePlayer();
  const last = heard.at(-1);

  return (
    <div className="bars" role="group" aria-label="Chord bars">
      {chords.map((chord, i) => {
        const struck = last?.index === i;
        return (
          <button
            key={chordName(chord)}
            type="button"
            className="bar"
            aria-label={`Play ${chordName(chord)}`}
            style={{ ...skyVars(chord.sky), "--i": i } as React.CSSProperties}
            onClick={() => player.play(i)}
          >
            <span key={struck ? last.id : "idle"} className={struck ? "bar-metal struck" : "bar-metal"} />
            <ChordName chord={chord} />
          </button>
        );
      })}
    </div>
  );
}
