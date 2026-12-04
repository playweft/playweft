// Lift black to #1C1C1C while keeping white fixed and midtones close to the source.
const gamma = {
  type: "gamma",
  amplitude: 227 / 255,
  exponent: 1.2,
  offset: 28 / 255,
} as const;

export default function GameIconFilters() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      style={{ position: "absolute", pointerEvents: "none" }}
    >
      <defs>
        <filter id="game-icon-gamma" colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR {...gamma} />
            <feFuncG {...gamma} />
            <feFuncB {...gamma} />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  );
}
