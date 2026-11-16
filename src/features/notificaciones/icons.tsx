import type { NotificationIconKind } from './notifText'

/** Trazos de los iconos de las notificaciones (lienzo SCRUM-192; decorativos, el texto va al lado). */
const PATHS: Record<NotificationIconKind, string[]> = {
  versus: ['M5 5l6 14M11 5L5 19M14 8h5l-5 8h5'],
  check: ['M5 12l5 5 9-10'],
  cross: ['M6 6l12 12M18 6L6 18'],
  score: ['M4 6h16v12H4zM12 6v12M7.5 10.5v3M16.5 10.5v3'],
  comment: ['M4 5h16v11H9l-5 4z'],
  cheer: ['M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.500A4 4 0 0 1 19 11c0 5.500-7 10-7 10z'],
  person: ['M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M4 21c0-4 4-6 8-6s8 2 8 6'],
  bell: ['M6 9a6 6 0 0 1 12 0c0 6 2.500 7 2.500 8h-17C3.500 16 6 15 6 9z', 'M10 20a2 2 0 0 0 4 0'],
}

export function NotificationIcon({ kind, size = 22 }: { kind: NotificationIconKind; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      data-icon={kind}
    >
      {PATHS[kind].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
