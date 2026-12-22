import { useSyncExternalStore } from "react";
import { chords, nextChord } from "@/lib/chords";
import { Vibraphone } from "./Vibraphone";

const BAR_SECONDS = 2.6;
const MEMORY = 3;

export type PlayerState = {
  /** Current chord. */
  index: number;
  /** Chords sounded so far, newest last. */
  heard: { id: number; index: number }[];
  playing: boolean;
  /** Client coordinates of the latest strike, when the visitor aimed it. */
  strike?: { x: number; y: number };
};

const initial: PlayerState = { index: 0, heard: [], playing: false };
let state = initial;
let vibraphone: Vibraphone | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function update(change: Partial<PlayerState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

function schedule() {
  clearTimeout(timer);
  if (state.playing) timer = setTimeout(() => player.play(), BAR_SECONDS * 1000);
}

export const player = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  /** Sounds a chord, or the next one in the progression. */
  play(index?: number, strike?: PlayerState["strike"]) {
    const recent = state.heard.slice(-MEMORY).map((entry) => entry.index);
    const chosen = index ?? (state.heard.length ? nextChord(state.index, recent) : state.index);
    vibraphone ??= new Vibraphone();
    vibraphone.play(chords[chosen].notes);
    const id = (state.heard.at(-1)?.id ?? -1) + 1;
    update({ index: chosen, heard: [...state.heard.slice(-15), { id, index: chosen }], strike });
    schedule();
  },
  toggle() {
    const playing = !state.playing;
    update({ playing });
    if (playing) player.play();
    else clearTimeout(timer);
  },
  pause() {
    if (state.playing) player.toggle();
  },
};

export const usePlayer = () => useSyncExternalStore(player.subscribe, player.get, () => initial);
