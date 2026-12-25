interface AtervesMarkProps {
  size?: number;
  className?: string;
}

/**
 * Vesper Portal — Aterves's geometric brand mark.
 * Uses currentColor + var(--accent) so it adapts to every theme and accent preset.
 */
export function AtervesMark({ size = 16, className = "" }: AtervesMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M 27 10 H 37 L 54 54 H 44.5 L 32 21.5 L 19.5 54 H 10 Z"
        fill="currentColor"
      />
      <polygon
        points="32,38.5 37.5,44 32,49.5 26.5,44"
        fill="var(--accent)"
      />
    </svg>
  );
}
