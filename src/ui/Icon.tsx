const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  radar: 'M12 12l6-6M20 12a8 8 0 1 1-3-6.2M16 12a4 4 0 1 1-1.5-3.1',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  money: 'M5 4h12l2 2v14H5zM9 9h6M9 13h6M9 17h3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5h4',
  plus: 'M12 5v14M5 12h14',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  clock: 'M12 7v5l3.5 2M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  cross: 'M6 6l12 12M18 6L6 18',
  edit: 'M5 19h3L19 8l-3-3L5 16z',
  chart: 'M5 20V10M12 20V4M19 20v-7',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 18.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7z',
  out: 'M14 5h5v5M19 5l-8 8M17 14v5H5V7h5',
  back: 'M19 12H5M11 6l-6 6 6 6',
  ask: 'M9 9.2a3 3 0 1 1 4.4 2.6c-.9.5-1.4 1.2-1.4 2.2M12 18h.01',
  bulb: 'M9 17h6M10 20h4M8 13.5a5.5 5.5 0 1 1 8 0c-.7.7-1 1.5-1 2.5H9c0-1-.3-1.8-1-2.5z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
  send: 'M12 19V5M5.5 11.5 12 5l6.5 6.5',
  sound: 'M5 10v4h3l4 3.5v-11L8 10zM15.5 9.5a4 4 0 0 1 0 5M18 7.5a7 7 0 0 1 0 9',
  next: 'M9 5l7 7-7 7',
  copy: 'M9 9h10v11H9zM5 15V4h10',
} as const;

export type IconName = keyof typeof PATHS;

/** Always beside its own words, so screen readers skip it. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
