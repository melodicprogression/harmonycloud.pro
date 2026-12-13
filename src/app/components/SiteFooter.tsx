import Image from "next/image";
import Link from "next/link";
import { APP_STORE_URL } from "@/lib/content";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <Link href="/" className="brand" aria-label="Harmony Cloud home">
        <Image src="/brand/mark.png" alt="" width={28} height={28} />
        <span className="brand-name">Harmony Cloud</span>
      </Link>
      <p className="footer-note">Don’t practice in silence.</p>
      <nav className="footer-links" aria-label="Footer">
        <Link href="/privacy">Privacy</Link>
        <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">App Store</a>
      </nav>
    </footer>
  );
}
