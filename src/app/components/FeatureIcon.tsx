import type { FeatureIconName } from "@/lib/content";

const paths: Record<FeatureIconName, React.ReactNode> = {
  waves: (
    <>
      <circle cx="8" cy="16" r="2.25" />
      <path d="M13.5 10.5a7.6 7.6 0 0 1 0 11" />
      <path d="M18 6.5a13.2 13.2 0 0 1 0 19" />
      <path d="M22.5 2.75a18.6 18.6 0 0 1 0 26.5" />
    </>
  ),
  play: (
    <>
      <rect x="3.5" y="6" width="25" height="17.5" rx="4.5" />
      <path d="M13.75 11.25v7l6-3.5z" />
      <path d="M11 28h10" />
    </>
  ),
  improv: (
    <>
      <path d="M2.5 21.5c3.6 0 4.2-9.5 7.8-9.5s3.6 11.5 7.2 11.5 3.6-14.5 7.2-14.5c2.3 0 3.4 2.1 4.8 4.4" />
      <circle cx="10.3" cy="12" r="1.4" />
      <circle cx="17.5" cy="23.5" r="1.4" />
      <circle cx="24.7" cy="9" r="1.4" />
    </>
  ),
  growth: (
    <>
      <path d="M3.5 25.5 11 18l5 4.5L28 10" />
      <path d="M21 10h7v7" />
      <path d="M3.5 29h25" opacity="0.45" />
    </>
  ),
};

export function FeatureIcon({ name }: { name: FeatureIconName }) {
  const gradient = `icon-gradient-${name}`;
  return (
    <svg className="feature-icon" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7de3ff" />
          <stop offset="0.5" stopColor="#8a86ff" />
          <stop offset="1" stopColor="#f27dff" />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#${gradient})`} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {paths[name]}
      </g>
    </svg>
  );
}
