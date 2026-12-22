"use client";

import { useState, type FormEvent } from "react";

type Status = "idle" | "loading" | "success" | "error";

const messages: Record<Status, string> = {
  idle: "",
  loading: "",
  success: "You’re on the list.",
  error: "That didn’t go through. Check the address and try again.",
};

export function EmailSignup() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("loading");
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      setStatus(response.ok ? "success" : "error");
    } catch {
      setStatus("error");
    }
  }

  return (
    <form className="signup" onSubmit={handleSubmit}>
      <label htmlFor="signup-email">Get Harmony Cloud Pro updates</label>
      <div className="signup-field">
        <input
          id="signup-email"
          type="email"
          autoComplete="email"
          placeholder="Enter your email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setStatus("idle");
          }}
          readOnly={status === "loading"}
          required
        />
        <button type="submit" disabled={status === "loading" || status === "success"}>
          {status === "loading" ? "Sending" : "Sign up"}
        </button>
      </div>
      <p role="status">{messages[status]}</p>
    </form>
  );
}
