import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * The Lumen mark: an abstract letter L made from two gradient ribbons.
 *
 * Drawn inline rather than loaded as an image so the wordmark beside it uses
 * the app's own display font (an SVG file loaded through <img> cannot reach the
 * page's web fonts and falls back to whatever the system has). The paths and
 * colours are copied from `public/brand/lumen-mark.svg`, the source artwork.
 * Gradient ids are made unique per instance: two logos on one page (header and
 * drawer) would otherwise share ids and one could lose its fill.
 */
function LogoMark({ className }: { className?: string }) {
  const id = React.useId().replace(/:/g, "");

  return (
    <svg viewBox="100 15 410 410" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-v`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9B5CFF" />
          <stop offset=".55" stopColor="#7047F5" />
          <stop offset="1" stopColor="#4D55F4" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="1" y2=".25">
          <stop offset="0" stopColor="#4354F5" />
          <stop offset=".55" stopColor="#348CF7" />
          <stop offset="1" stopColor="#59D4F5" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id}-v)`}
        d="M120 180c0-25 10-48 29-66L247 25c18-16 45-3 45 21v178c0 24-10 46-28 63L143 398c-10 9-23 13-23 0V180Z"
      />
      <path
        fill={`url(#${id}-b)`}
        d="M143 398 273 282c18-16 41-25 66-25h126c24 0 37 27 21 45l-77 89c-18 21-44 33-72 33H160c-19 0-29-13-17-26Z"
      />
    </svg>
  );
}

interface LogoProps extends React.ComponentProps<"span"> {
  markOnly?: boolean;
}

function Logo({ className, markOnly = false, ...props }: LogoProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-2.5", className)}
      role="img"
      aria-label="Lumen"
      {...props}
    >
      <LogoMark className="size-8 shrink-0" />
      {!markOnly && (
        <span
          aria-hidden="true"
          className="font-display text-[1.6rem] leading-none font-semibold tracking-[-0.04em] text-foreground"
        >
          Lumen
        </span>
      )}
    </span>
  );
}

export { Logo, LogoMark };
