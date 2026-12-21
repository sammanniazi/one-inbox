import Image from "next/image";

/** The official white logo, for navy grounds. */
export const BrandLogo = ({ className = "h-8" }: { className?: string }) => (
  <Image src="/brand/etihad-town-white.png" alt="Etihad Town" width={457} height={128} priority unoptimized className={`w-auto ${className}`} />
);

/** The green sweep under the house in the logo, used large on navy grounds. */
export function Sweep({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden className={`pointer-events-none absolute ${className}`}>
      <path d="M0 220 C120 60 270 40 430 95 C560 140 680 130 800 30 L800 220 Z" fill="var(--color-navy-2)" />
      <path d="M0 220 C130 110 280 90 430 138 C570 182 700 160 800 78 C720 196 570 226 410 184 C260 146 120 160 0 220 Z" fill="var(--color-leaf)" />
    </svg>
  );
}
