import type { SVGProps } from 'react';

/**
 * Custom AEGIS geometric brand mark:
 * Twin chamfered shield pillars framing an open verification keystone.
 * Reads crisply at 16px in navigation and scales to 220px as the hero watermark.
 */
export function AegisMark({
  size = 24,
  className = '',
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {/* Left chamfered pillar */}
      <path
        d="M4.5 4.25L10.75 2.5V15.25L4.5 11.75V4.25Z"
        fill="currentColor"
      />
      {/* Right chamfered pillar */}
      <path
        d="M19.5 4.25L13.25 2.5V15.25L19.5 11.75V4.25Z"
        fill="currentColor"
        fillOpacity="0.62"
      />
      {/* Lower converging keystone */}
      <path
        d="M4.5 14.3L12 18.6L19.5 14.3V16.65L12 21.5L4.5 16.65V14.3Z"
        fill="currentColor"
      />
    </svg>
  );
}
