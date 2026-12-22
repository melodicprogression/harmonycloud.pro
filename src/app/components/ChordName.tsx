import type { Chord } from "@/lib/chords";

export function ChordName({ chord: { root, quality, bass } }: { chord: Chord }) {
  return (
    <span className="chord">
      {root}
      <sup>{quality}</sup>
      {bass && `/${bass}`}
    </span>
  );
}
