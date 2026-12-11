import { chords, features, testimonials, values } from "@/lib/content";
import { AppStoreBadge, EmailSignup, FadeIn, FeatureIcon, SceneCanvas, Spotlight } from "./components";

export default function Home() {
  return (
    <>
      <SceneCanvas />
      <main className="landing">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow hero-enter">Generative ear training</p>
            <h1 className="display-xl hero-enter">
              Progressions that <em>surprise.</em>
            </h1>
            <p className="lede hero-enter">
              Pick your chords, set the tempo, sound, and key, and let our human-crafted algorithm write unending, musical
              progressions. Your ears train on living harmony, never mechanical drills.
            </p>
            <div className="hero-actions hero-enter">
              <AppStoreBadge />
              <a href="#inside" className="text-link">
                See how it works <span aria-hidden="true">↓</span>
              </a>
            </div>
          </div>
          <div className="note-anchor hero-stage" data-note-anchor="hero" />
          <p className="strum-hint" aria-hidden="true">
            <span className="strum-icon" />
            Sweep the staff to strum
          </p>
        </section>

        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {[...chords, ...chords].map((chord, i) => (
              <span key={i}>{chord}</span>
            ))}
          </div>
        </div>

        <section className="statement">
          <FadeIn>
            <p className="statement-line">The chords you choose,</p>
          </FadeIn>
          <div className="note-anchor statement-stage" data-note-anchor="statement" />
          <FadeIn>
            <p className="statement-line">
              woven into <em>real music.</em>
            </p>
          </FadeIn>
          <FadeIn delay={120}>
            <p className="statement-caption">From I–IV–V to hundreds of chords.</p>
          </FadeIn>
        </section>

        <section className="section" id="inside">
          <FadeIn className="section-head">
            <p className="eyebrow">01 — How you practice</p>
            <h2 className="display-l">
              Every session, shaped <em>to your ears.</em>
            </h2>
          </FadeIn>
          <Spotlight className="feature-grid">
            {features.map((feature, i) => (
              <FadeIn key={feature.title} delay={i * 90}>
                <article className="glass feature-card">
                  <div className="feature-top">
                    <FeatureIcon name={feature.icon} />
                    <span className="feature-index">0{i + 1}</span>
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </article>
              </FadeIn>
            ))}
          </Spotlight>
        </section>

        <section className="section">
          <FadeIn className="section-head">
            <p className="eyebrow">02 — The algorithm</p>
            <h2 className="display-l">
              Generative, yet <em>musical.</em>
            </h2>
          </FadeIn>
          <div className="value-list">
            {values.map((value, i) => (
              <FadeIn key={value.title} className="value-row">
                <span className="value-index">0{i + 1}</span>
                <h3 className="value-title">{value.title}</h3>
                <p className="value-body">{value.description}</p>
              </FadeIn>
            ))}
          </div>
        </section>

        <section className="section">
          <FadeIn className="section-head">
            <p className="eyebrow">03 — From the practice room</p>
            <h2 className="display-l">
              Musicians hear the <em>difference.</em>
            </h2>
          </FadeIn>
          <Spotlight className="testimonial-grid">
            {testimonials.map((testimonial, i) => (
              <FadeIn key={testimonial.author} delay={i * 90}>
                <figure className="glass testimonial-card">
                  <span className="quote-mark" aria-hidden="true">
                    “
                  </span>
                  <blockquote>
                    <p>{testimonial.quote}</p>
                  </blockquote>
                  <figcaption>
                    <cite>{testimonial.author}</cite>
                    <span>{testimonial.title}</span>
                  </figcaption>
                </figure>
              </FadeIn>
            ))}
          </Spotlight>
        </section>

        <section className="cta">
          <div className="note-anchor cta-stage" data-note-anchor="cta" />
          <FadeIn className="cta-copy">
            <h2 className="display-l">
              Start hearing <em>real harmony.</em>
            </h2>
            <p className="lede">Free to download for iPhone, iPad, Apple silicon Macs, and Apple Vision Pro.</p>
            <AppStoreBadge />
          </FadeIn>
        </section>
      </main>
      <EmailSignup />
    </>
  );
}
