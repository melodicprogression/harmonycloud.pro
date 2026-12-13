export const APP_STORE_URL = "https://apps.apple.com/us/app/harmony-cloud-pro/id6748590924";

export type FeatureIconName = "waves" | "play" | "improv" | "growth";

export const features: { title: string; description: string; icon: FeatureIconName }[] = [
  {
    title: "Adaptive ear training",
    description: "Practice 1000+ exercises across hundreds of chords, matched to your level.",
    icon: "waves",
  },
  {
    title: "Stefon Harris lessons",
    description: "Co-creator Stefon Harris shows how chords create emotion in exclusive video lessons guided by feel.",
    icon: "play",
  },
  {
    title: "Improvise in any style",
    description: "Choose your chord palette and play over unending, unpredictable progressions at your own tempo and key.",
    icon: "improv",
  },
  {
    title: "Measure what you hear",
    description: "Track your progress as your ears move from recognizing basic triads to hearing complex voicings.",
    icon: "growth",
  },
];

export const values = [
  {
    title: "Real music, without AI.",
    description:
      "A proprietary, human-crafted algorithm stitches your chosen chords into unending progressions that are unpredictable, yet musical.",
  },
  {
    title: "Full control, any style.",
    description:
      "Control tempo, volume, sounds, key signature, and chord sets across any genre. Built to fit any musician or teacher.",
  },
  {
    title: "Learn harmony by how it feels.",
    description:
      "Co-created by jazz vibraphonist and educator Stefon Harris to teach how chords create emotion, training your ears without theory homework.",
  },
];

export const testimonials = [
  {
    quote:
      "My ability to hear certain things more clearly is helping to allow me to simultaneously pay attention to more details in music that I previously overlooked. Highly recommended!",
    author: "Philip Dizack",
    title: "Trumpeter & Educator",
  },
  {
    quote:
      "There is no tool that has such a scope of harmonic possibilities in its engine, while also handling the progressions in a musical way. There is no equivalent digital music learning tool out there.",
    author: "Oliver Glynn",
    title: "Pianist",
  },
  {
    quote:
      "This app is amazing. I wish I hadn't waited so long to dig in. It would've helped so many of my students. I'm making this a regular part of my teaching from here on out.",
    author: "Professor Greg Tardy",
    title: "University of Tennessee",
  },
];

/** Ticker chords; `notes` voices each across the five staff strings as MIDI note numbers, bottom line first. */
export const chords: { name: string; notes: [number, number, number, number, number] }[] = [
  // F major. Keep a singing top line over the minor iv and the ii–V back home.
  { name: "Fmaj9", notes: [41, 52, 57, 60, 67] },
  { name: "Gm9", notes: [43, 53, 58, 62, 69] },
  { name: "C7♭13", notes: [48, 52, 58, 60, 68] },
  { name: "Fmaj9/A", notes: [45, 53, 60, 64, 67] },
  { name: "B♭maj9", notes: [46, 57, 60, 62, 65] },
  { name: "B♭m6/9", notes: [46, 55, 60, 61, 65] },
  { name: "Am9", notes: [45, 55, 59, 60, 64] },
  { name: "D7♭9", notes: [38, 54, 57, 60, 63] },
  { name: "Gm9", notes: [43, 53, 57, 58, 62] },
  { name: "C13sus4", notes: [36, 53, 57, 58, 62] },
  { name: "C13", notes: [36, 52, 57, 58, 62] },
  { name: "C7♭9", notes: [36, 55, 58, 61, 64] },
];
