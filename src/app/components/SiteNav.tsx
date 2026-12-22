import Image from "next/image";
import Link from "next/link";
import { APP_STORE_URL } from "@/lib/content";

export function SiteNav() {
  return (
    <header className="nav">
      <Link href="/" aria-label="Harmony Cloud home">
        <Image src="/brand/mark.png" alt="" width={44} height={44} priority />
      </Link>
      <a className="nav-get" href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
        Get the app
      </a>
    </header>
  );
}
