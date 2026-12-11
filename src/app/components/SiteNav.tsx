import Image from "next/image";
import Link from "next/link";
import { APP_STORE_URL } from "@/lib/content";

export function SiteNav() {
  return (
    <header className="site-nav">
      <Link href="/" className="brand" aria-label="Harmony Cloud home">
        <Image src="/brand/mark.png" alt="" width={34} height={34} priority />
        <span className="brand-name">Harmony Cloud</span>
      </Link>
      <a className="nav-cta" href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
        Get the app
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
    </header>
  );
}
