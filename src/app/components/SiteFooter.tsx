import Link from "next/link";
import { APP_STORE_URL } from "@/lib/content";

export function SiteFooter() {
  return (
    <footer className="footer">
      <p>Harmony Cloud</p>
      <nav aria-label="Footer">
        <Link href="/privacy">Privacy</Link>
        <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
          App Store
        </a>
      </nav>
    </footer>
  );
}
