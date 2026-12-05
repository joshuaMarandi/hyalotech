import { Leaf } from "lucide-react";
import { cn } from "@/lib/utils";

/** Logo mark and name. Placeholder mark until the client supplies the logo. */
export function BrandMark({ name, inverted = false, className }: { name: string; inverted?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 text-lg font-semibold tracking-tight", inverted ? "text-primary-foreground" : "text-primary", className)}>
      <span className="flex size-9 items-center justify-center rounded-lg bg-brand-accent text-brand-accent-foreground">
        <Leaf className="size-5" aria-hidden />
      </span>
      {name}
    </span>
  );
}

/**
 * Decorative outline of field plots, drawn in thin lines on dark brand
 * surfaces. Flat strokes only (no gradient or blur).
 */
export function FieldPattern({ className }: { className?: string }) {
  return (
    <svg className={cn("pointer-events-none absolute inset-0 h-full w-full", className)} viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
        <path d="M40 80 L210 52 L260 190 L70 230 Z" />
        <path d="M210 52 L400 30 L430 170 L260 190" />
        <path d="M400 30 L570 60 L560 200 L430 170" />
        <path d="M70 230 L260 190 L300 360 L90 400 Z" />
        <path d="M260 190 L430 170 L470 330 L300 360" />
        <path d="M430 170 L560 200 L575 350 L470 330" />
        <path d="M90 400 L300 360 L320 540 L110 570 Z" />
        <path d="M300 360 L470 330 L500 520 L320 540" />
        <path d="M470 330 L575 350 L580 530 L500 520" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="0.8" strokeDasharray="3 6">
        <path d="M95 120 L230 100 M100 150 L240 130 M105 180 L248 160" />
        <path d="M310 230 L440 214 M315 260 L448 245 M320 290 L455 276" />
        <path d="M140 440 L295 410 M145 470 L300 442 M150 500 L305 474" />
      </g>
      <g fill="currentColor">
        <circle cx="165" cy="140" r="4" />
        <circle cx="365" cy="265" r="4" />
        <circle cx="210" cy="470" r="4" />
        <circle cx="500" cy="110" r="4" />
      </g>
    </svg>
  );
}
