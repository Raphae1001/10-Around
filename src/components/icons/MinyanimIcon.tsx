import type { SVGProps } from "react";

type MinyanimIconProps = Omit<SVGProps<SVGSVGElement>, "children"> & {
  /** Lucide-style weight: 1.8 inactive, 2.4 active. Dots scale with it. */
  strokeWidth?: number;
  /** Active tab: the center fills and dots grow slightly. */
  filled?: boolean;
};

/** Ring of 10 dots around a center circle — "10 around you". 24x24 grid, currentColor. */
const DOTS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
  return { cx: 12 + 9 * Math.cos(a), cy: 12 + 9 * Math.sin(a) };
});

export function MinyanimIcon({
  strokeWidth = 1.8,
  filled = false,
  className,
  ...props
}: MinyanimIconProps) {
  const sw = Number(strokeWidth);
  const dotR = filled ? 1.45 : sw * 0.6;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {DOTS.map((d, i) => (
        <circle
          key={i}
          cx={d.cx.toFixed(2)}
          cy={d.cy.toFixed(2)}
          r={dotR.toFixed(2)}
          fill="currentColor"
          stroke="none"
        />
      ))}
      <circle cx={12} cy={12} r={filled ? 3.6 : 3} fill={filled ? "currentColor" : "none"} />
    </svg>
  );
}
