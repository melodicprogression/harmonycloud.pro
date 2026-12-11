"use client";

import { useState, useEffect, FormEvent, ChangeEvent } from "react";
import { SubmitButton } from "./SubmitButton";

type Status = "idle" | "loading" | "success" | "error";

export function EmailSignup() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [dismissed, setDismissed] = useState(false);
  const [fading, setFading] = useState(false);
  const [canShow, setCanShow] = useState(false);

  // Only show once the visitor has scrolled past the hero
  useEffect(() => {
    function handleScroll() {
      setCanShow(window.scrollY >= window.innerHeight * 0.9);
    }

    handleScroll(); // Check initial position
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (status !== "success") return;
    const fadeTimeout = setTimeout(() => setFading(true), 1500);
    const dismissTimeout = setTimeout(() => setDismissed(true), 2200);
    return () => {
      clearTimeout(fadeTimeout);
      clearTimeout(dismissTimeout);
    };
  }, [status]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim()) return;

    setStatus("loading");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });

      if (response.ok) {
        setStatus("success");
      } else {
        setStatus("error");
      }
    } catch {
      setStatus("error");
    }
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    setEmail(e.target.value);
    if (status === "error") setStatus("idle");
  }

  if (dismissed || !canShow) return null;
  return (
    <div className="banner-dock">
      <div className={`floating-banner ${fading ? "fading" : ""}`}>
        <div className="banner-content">
          <div className="banner-text">
            <span className="banner-title">
              {status === "success" ? "You’re on the list." : "Get Harmony Cloud Pro updates"}
            </span>
            <span className="banner-subtitle">Thousands of musicians sharpening their ears together.</span>
          </div>
          <form onSubmit={handleSubmit} className="banner-form">
            <input
              type="email"
              value={email}
              onChange={handleChange}
              placeholder="Enter your email"
              disabled={status === "loading" || status === "success"}
              className="banner-input"
              aria-label="Email address"
              required
            />
            <SubmitButton status={status} disabled={!email.trim()} />
          </form>
          <button
            className="banner-dismiss"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
