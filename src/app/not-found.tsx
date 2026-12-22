import Link from "next/link";

export default function NotFound() {
  return (
    <main className="legal">
      <h1>This page is a rest.</h1>
      <p className="legal-body">
        There’s nothing to play here. <Link href="/">Back to Harmony Cloud</Link>
      </p>
    </main>
  );
}
