/** Inline, decorative icons. Every use sits beside a text label. */
const PATHS = {
  shield: 'M12 3l7 3v5c0 4.6-2.9 8.2-7 10-4.1-1.8-7-5.4-7-10V6l7-3z',
  high: 'M12 4l9 16H3L12 4zM12 10v4M12 17v.01',
  medium: 'M12 3l9 9-9 9-9-9 9-9zM12 8v5M12 16v.01',
  low: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 11v5M12 8v.01',
  none: 'M12 4a8 8 0 100 16 8 8 0 000-16zM8.5 12.2l2.4 2.4 4.6-4.8',
  unknown: 'M9 9a3 3 0 114.6 2.5c-1 .7-1.6 1.2-1.6 2.5M12 17.5v.01',
  failed: 'M12 4a8 8 0 100 16 8 8 0 000-16zM9.5 9.5l5 5M14.5 9.5l-5 5',
  clock: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l2.5 2',
  spinner: 'M12 4a8 8 0 108 8',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  clip: 'M8 12.5l5.8-5.8a2.8 2.8 0 014 4L10 18.5a4.6 4.6 0 01-6.5-6.5L11 4.5',
  retry: 'M19 12a7 7 0 11-2-4.9M19 4v4h-4',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  upload: 'M12 16V5M7.5 9L12 4.5 16.5 9M5 16v3h14v-3',
  person: 'M12 4a4 4 0 100 8 4 4 0 000-8zM5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5',
  organization: 'M5 20V5h9v15M14 10h5v10M3 20h18M8 9h3M8 13h3',
  amount: 'M12 4v16M16 7.5c-.8-1-2.2-1.5-4-1.5-2.3 0-4 1-4 2.9 0 4.1 8.2 2 8.2 6.2 0 1.9-1.8 2.9-4.2 2.9-1.9 0-3.5-.6-4.3-1.7',
  account: 'M3 6h18v12H3zM3 10h18M7 15h4',
  location: 'M12 21c4-4.3 6-7.5 6-10.5a6 6 0 10-12 0c0 3 2 6.2 6 10.5zM12 8.5a2 2 0 100 4 2 2 0 000-4z',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className={name === 'spinner' ? 'icon icon--spin' : 'icon'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
