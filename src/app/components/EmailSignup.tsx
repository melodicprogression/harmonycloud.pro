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

  // Keep the whole statement clear, including when scrolling back up.
  useEffect(() => {
    const statement = document.querySelector(".statement");
    if (!statement) return;
    const update = () => setCanShow(statement.getBoundingClientRect().bottom <= 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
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
