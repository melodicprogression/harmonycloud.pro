import Image from "next/image";
import { APP_STORE_URL } from "@/lib/content";

export function AppStoreBadge() {
  return (
    <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className="app-store-badge">
      <Image src="/appstore.png" alt="Download on the App Store" width={168} height={56} />
    </a>
  );
}
