import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found">
      <p className="eyebrow">404</p>
      <h1 className="display-l">
        This measure is <em>empty.</em>
      </h1>
      <Link href="/" className="text-link">
        Back to Harmony Cloud <span aria-hidden="true">→</span>
      </Link>
    </main>
  );
}
