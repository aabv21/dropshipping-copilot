const PATHS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  radar: 'M12 12l6-6M20 12a8 8 0 1 1-3-6.2M16 12a4 4 0 1 1-1.5-3.1',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  money: 'M5 4h12l2 2v14H5zM9 9h6M9 13h6M9 17h3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  bulb: 'M9 17h6M10 20h4M8 13.5a5.5 5.5 0 1 1 8 0c-.7.7-1 1.5-1 2.5H9c0-1-.3-1.8-1-2.5z',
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
