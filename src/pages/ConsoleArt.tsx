import { cx } from "../components/ui/utils";

// The same four small ink drawings are used as covers and as compact list icons.
const fills = [
  "bg-[var(--console-model-blue)]",
  "bg-[var(--console-model-orange)]",
  "bg-[var(--console-model-sand)]",
  "bg-[var(--console-model-green)]",
];

const drawings = [
  <g key="models">
    <path d="M19 24 41 12l20 10-21 12Z" fill="#fff" fillOpacity=".7" />
    <path d="M20 25q10-6.1 22-12.4l19.5 10.7L40 35 20 25l.6 19L40 55l21-12 .5-19M40 35l.1 19M30 19l20 10M30 31v18M50 30v18M21 35l18.6 10.5L61 33" />
    <path d="M11 43c-6.2-7 13.6-19.2 23-23M54 15c19-5.3 22 2.8 7.8 14.1C45 42.5 17.5 49 11 43" stroke="#fff" strokeWidth="2.1" />
    <path d="m19 10 .5 7M16 14h7m40 30 1 8m-5-4 9-1" />
    <circle cx="18" cy="44.5" r="3.4" fill="#fff" stroke="none" />
    <circle cx="59" cy="14.5" r="2.9" fill="currentColor" stroke="none" />
  </g>,
  <g key="keys">
    <path
      d="M24 33C14 32 12 22 18 16c4-4 16-3 21 2M15 39c-5.7 2.4-3.4 9.1 3.1 8.3 7.1-.9 14.8-8.8 19.8-14.2"
      stroke="#fff"
      strokeWidth="2.3"
    />
    <path
      d="M44 29c-3.5-5.5-1.5-13 4-16.1 8-4.5 16.2-.6 17.4 7.1 1.4 9.1-5.4 16.1-14.1 14.5L32 54l-8 .3.4-8.1 5.1-.5v-5l5.1.2.4-4.2Z"
      fill="#fff"
      fillOpacity=".22"
    />
    <path d="M29 50.5 46 34m9-14c1.6-3.2 6-1.1 5.7 1.5-.3 3.6-6.7 3.7-5.7-1.5Z" />
    <path d="M27 8c.5 6.3 2.1 8.3 8 9-5.8 1.3-7.2 2.6-7.8 9-1.6-6-2.3-8-8.2-8.5 5.5-1.5 7.1-3.5 8-9.5Z" fill="#fff" stroke="none" />
    <path d="m58 41 1 10m-6-5.5 10 .5M13 25l-3-1m6 6-5 2" />
  </g>,
  <g key="route">
    <path d="M10 45q8-8 19-7c17.4 1.3 21.7 19.3 7 18-8.6-.7-2.6-12 6-17" strokeDasharray="3.3 4" />
    <path d="M15 21C32 16 45 15 67 8L55 50 40 34l-9 9 .9-15Z" fill="#fff" fillOpacity=".9" stroke="none" />
    <path d="M14 22Q39 16 67 9L55 49 40 34 31 44l.8-16L14 22Zm18 6L67 9 39.8 34M31 43l5-12 18.4 17.3" />
    <path d="M22 8v7m-4-4 8 .6m36 26 5 1m-2-6 4-3" />
    <circle cx="10" cy="45" r="3.2" fill="currentColor" stroke="none" />
  </g>,
  <g key="queue">
    <path d="M19 15 52 9l5 40-33 5Z" fill="#fff" fillOpacity=".7" stroke="none" />
    <path d="M18 15q18-3 33-5l6 38-34 5.5L18 15Z" />
    <path d="m25 24 5 3 5-8m2.5 4 8-1M27 35l4 3 5-7m-8 14 9.5-1.5" />
    <path
      d="M52 30c7.8-.9 14.1 4.7 14.6 11.4.5 7.7-5 14-11.7 14.3-7.1.4-13.7-4.9-13.8-12C41 36.1 45 31 52 30Z"
      fill="var(--console-model-green)"
    />
    <path d="m53.5 35 .4 8 6 3.5M11 22l-4-2m6-3-4-5m7 1-1-5" />
    <path d="m63 13 .7 10M58 18l10-.5" stroke="#fff" strokeWidth="2.8" />
  </g>,
];

export function ConsoleArt({ index }: { index: number }) {
  const picture = index % drawings.length;
  return (
    <span
      aria-hidden="true"
      className={cx(
        "flex size-12 shrink-0 items-center justify-center rounded-lg sm:h-[90px] sm:w-full sm:rounded-none",
        fills[picture],
      )}
    >
      <svg
        viewBox="0 0 80 64"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        className="h-8 w-10 text-[#201e1a] transition-transform duration-200 ease-out group-hover/console-card:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none sm:h-16 sm:w-20"
      >
        {drawings[picture]}
      </svg>
    </span>
  );
}
