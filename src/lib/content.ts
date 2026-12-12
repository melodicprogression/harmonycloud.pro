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
  { name: "Cmaj9", notes: [48, 55, 59, 62, 64] },
  { name: "A7♭13", notes: [45, 55, 59, 61, 65] },
  { name: "Dm11", notes: [50, 55, 60, 65, 69] },
  { name: "G13sus4", notes: [43, 53, 60, 64, 69] },
  { name: "E♭maj7♯11", notes: [51, 58, 62, 67, 69] },
  { name: "F♯ø7", notes: [42, 52, 57, 60, 64] },
  { name: "B7♯9", notes: [47, 51, 57, 62, 66] },
  { name: "Em(add9)", notes: [40, 47, 55, 66, 71] },
  { name: "D♭6/9", notes: [49, 53, 58, 63, 68] },
  { name: "A♭13", notes: [44, 54, 60, 65, 70] },
  { name: "Gm(maj7)", notes: [43, 54, 58, 62, 67] },
  { name: "C7alt", notes: [48, 52, 58, 63, 68] },
];
