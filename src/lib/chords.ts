import type { CSSProperties } from "react";

/** Colors of a sky, top to bottom, then its clouds in light and in shade. */
export type Sky = { zenith: string; mid: string; horizon: string; light: string; shade: string };

export type Chord = {
  root: string;
  quality: string;
  bass?: string;
  /** MIDI notes, low to high. */
  notes: [number, number, number, number, number];
  /** Indexes of the chords that can follow this one. */
  next: number[];
  sky: Sky;
};

/** F major, with a borrowed minor iv and a flat VI. */
export const chords: Chord[] = [
  {
    root: "F", quality: "maj9", notes: [41, 52, 57, 60, 67], next: [1, 4, 6, 7, 11],
    sky: { zenith: "#0b3fc4", mid: "#3f8bf2", horizon: "#bfe2ff", light: "#ffffff", shade: "#9dbcf0" },
  },
  {
    root: "G", quality: "m9", notes: [43, 53, 58, 62, 69], next: [8, 9, 10, 2],
    sky: { zenith: "#04505f", mid: "#1f9c9c", horizon: "#d8f2c4", light: "#fbfff2", shade: "#86c9c4" },
  },
  {
    root: "C", quality: "7♭13", notes: [48, 52, 58, 60, 68], next: [0, 3],
    sky: { zenith: "#7a1220", mid: "#ee4b2b", horizon: "#ffc27a", light: "#fff3e2", shade: "#f29a86" },
  },
  {
    root: "F", quality: "maj9", bass: "A", notes: [45, 53, 60, 64, 67], next: [4, 7, 11],
    sky: { zenith: "#4a4fd8", mid: "#8f9bff", horizon: "#ffe3ee", light: "#ffffff", shade: "#b9b6f5" },
  },
  {
    root: "B♭", quality: "maj9", notes: [46, 57, 60, 62, 65], next: [1, 5, 6],
    sky: { zenith: "#39349c", mid: "#e5677f", horizon: "#ffd592", light: "#fff6e6", shade: "#eba0a6" },
  },
  {
    root: "B♭", quality: "m6/9", notes: [46, 55, 60, 61, 65], next: [0, 3, 6],
    sky: { zenith: "#2a1160", mid: "#7b3fd0", horizon: "#f3a8e0", light: "#fdeeff", shade: "#b48be0" },
  },
  {
    root: "A", quality: "m9", notes: [45, 55, 59, 60, 64], next: [4, 7, 11],
    sky: { zenith: "#26405e", mid: "#6f93b4", horizon: "#f2d9d3", light: "#fdfbfa", shade: "#a9b8cb" },
  },
  {
    root: "D", quality: "7♭9", notes: [38, 54, 57, 60, 63], next: [1, 8],
    sky: { zenith: "#6d0a4e", mid: "#e02f7c", horizon: "#ffb3a1", light: "#fff0ee", shade: "#ee93b4" },
  },
  {
    root: "C", quality: "13sus4", notes: [36, 53, 57, 58, 62], next: [9, 10],
    sky: { zenith: "#0a6a8c", mid: "#46c1d8", horizon: "#ffe0ea", light: "#ffffff", shade: "#9fd6e4" },
  },
  {
    root: "C", quality: "13", notes: [36, 52, 57, 58, 62], next: [0, 3, 6, 10],
    sky: { zenith: "#b3450b", mid: "#f99a2c", horizon: "#fff0ad", light: "#fffbec", shade: "#f7c287" },
  },
  {
    root: "C", quality: "7♭9", notes: [36, 55, 58, 61, 64], next: [0, 3],
    sky: { zenith: "#07473a", mid: "#27a878", horizon: "#e4f7a4", light: "#fbffee", shade: "#93d6b0" },
  },
  {
    root: "D♭", quality: "maj7♯11", notes: [37, 53, 56, 60, 67], next: [8, 10, 0],
    sky: { zenith: "#101a6b", mid: "#4460e6", horizon: "#a9f0e6", light: "#f3fffd", shade: "#93aef0" },
  },
];

export const chordName = ({ root, quality, bass }: Chord) => `${root}${quality}${bass ? `/${bass}` : ""}`;

/** Picks a chord that can follow `from`, avoiding `recent` ones when another is available. */
export function nextChord(from: number, recent: number[]) {
  const options = chords[from].next;
  const fresh = options.filter((index) => !recent.includes(index));
  const pool = fresh.length ? fresh : options;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** A sky as CSS custom properties. */
export const skyVars = (sky: Sky) =>
  Object.fromEntries(Object.entries(sky).map(([name, color]) => [`--${name}`, color])) as CSSProperties;
