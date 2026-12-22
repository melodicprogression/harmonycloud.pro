import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";

import { chords, skyVars } from "@/lib/chords";
import { SiteNav } from "./components";
import "./css/globals.css";

const sans = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-sans", display: "swap" });

const title = "Harmony Cloud Pro: ear training with living harmony";
const description =
  "Pick your chords and hear a human-crafted algorithm write unending, musical progressions. Ear training for iPhone and iPad, co-created by Stefon Harris.";

export const metadata: Metadata = {
  metadataBase: new URL("https://harmonycloud.pro"),
  title,
  description,
  openGraph: { type: "website", title, description },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: chords[0].sky.zenith,
  viewportFit: "cover",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={sans.variable}>
      <body style={skyVars(chords[0].sky)}>
        <SiteNav />
        {children}
      </body>
    </html>
  );
}
