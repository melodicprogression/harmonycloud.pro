import Image from "next/image";
import { features, testimonials, values } from "@/lib/content";
import {
  AppStoreBadge,
  ChordReadout,
  EmailSignup,
  NoteButton,
  SiteFooter,
  SkyStage,
  VibraphoneBars,
} from "./components";

export default function Home() {
  return (
    <main>
      <SkyStage />

      <section className="hero" data-sky="hero">
        <h1 className="wordmark">
          <span data-wordmark>Harmony</span> <span data-wordmark>Cloud</span>
        </h1>
        <NoteButton place="hero" />
        <div className="shore">
          <ChordReadout hint="Strike the note" />
          <div className="pitch">
            <p>
              Pick your chords, set the tempo, sound, and key, and let our human-crafted algorithm write unending,
              musical progressions.
            </p>
            <AppStoreBadge />
          </div>
        </div>
      </section>

      <div className="ground ground-first">
        <section className="wrap instrument">
          <h2>The chords you choose, woven into real music.</h2>
          <VibraphoneBars />
          <div className="instrument-foot">
            <ChordReadout hint="Strike a bar" />
            <p>
              Each chord leads to one of a few others, so the path changes every time. These are twelve. The app has
              hundreds.
            </p>
          </div>
        </section>

        <section className="wrap app">
          <h2>Every session, shaped to your ears.</h2>
          <ul>
            {features.map((feature) => (
              <li key={feature.title}>
                <div className="phone">
                  <Image src={feature.screen} alt={feature.alt} width={828} height={1792} sizes="(max-width: 760px) 78vw, 28vw" />
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </li>
            ))}
          </ul>
        </section>

      </div>

      <section className="wrap window-band">
        <div className="window" data-sky="window">
          <h2>Real music, without AI.</h2>
          <NoteButton place="window" />
          <p>
            A proprietary, human-crafted algorithm stitches your chosen chords into unending progressions that are
            unpredictable, yet musical.
          </p>
        </div>
      </section>

      <div className="ground ground-last">
        <section className="wrap points">
          {values.map((value) => (
            <div key={value.title}>
              <h3>{value.title}</h3>
              <p>{value.description}</p>
            </div>
          ))}
        </section>

        <section className="wrap voices" aria-label="What musicians say">
          {testimonials.map((voice) => (
            <figure key={voice.author}>
              <blockquote>
                <p>“{voice.quote}”</p>
              </blockquote>
              <figcaption>
                <cite>{voice.author}</cite>
                {voice.title}
              </figcaption>
            </figure>
          ))}
        </section>
      </div>

      <section className="finale" data-sky="finale">
        <h2>Don’t practice in silence.</h2>
        <NoteButton place="finale" />
        <div className="shore">
          <div className="pitch">
            <p>Free to download for iPhone, iPad, Apple silicon Macs, and Apple Vision Pro.</p>
            <AppStoreBadge />
          </div>
          <EmailSignup />
        </div>
        <SiteFooter />
      </section>
    </main>
  );
}
