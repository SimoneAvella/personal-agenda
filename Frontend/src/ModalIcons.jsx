import { useId } from "react";

export function HeaderAddIcon({ size = 23, className = "header-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bg`} x1="3" y1="2" x2="21" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="19" height="19" rx="6.2" fill={`url(#${uid}-bg)`} stroke="#94a3b8" strokeWidth="1.35" />
      <path d="M5.5 5.2c1.2-0.8 2.8-1.2 6.5-1.2s5.3.4 6.5 1.2" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M12 7.5v9M7.5 12h9" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function TrashModalIcon({ size = 24, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-body`} x1="5.5" y1="8" x2="18.5" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e0f2fe" />
          <stop offset="50%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
        <linearGradient id={`${uid}-lid`} x1="4" y1="5" x2="20" y2="8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="50%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <path d="M9.1 5.1V3.9c0-.8.6-1.4 1.4-1.4h3c.8 0 1.4.6 1.4 1.4v1.2" stroke="#0369a1" strokeWidth="2" strokeLinecap="round" />
      <path d="M6.1 7.9h11.8l-1 11.4a2.2 2.2 0 0 1-2.2 2H9.3a2.2 2.2 0 0 1-2.2-2L6.1 7.9z" fill={`url(#${uid}-body)`} stroke="#0284c7" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.1 10.6l.5 7.4" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.3" strokeLinecap="round" />
      <rect x="4" y="4.9" width="16" height="3.1" rx="1.5" fill={`url(#${uid}-lid)`} stroke="#0284c7" strokeWidth="1.5" />
      <line x1="6.4" y1="5.9" x2="14.5" y2="5.9" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="1" strokeLinecap="round" />
      <line x1="10.3" y1="11.1" x2="10.5" y2="17.3" stroke="#0369a1" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="13.7" y1="11.1" x2="13.5" y2="17.3" stroke="#0369a1" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function OverdueModalIcon({ size = 24, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-tri`} x1="12" y1="3" x2="12" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="55%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <path
        d="M10.3 3.9a1.95 1.95 0 0 1 3.4 0l7.7 13.5A1.95 1.95 0 0 1 19.7 20.3H4.3a1.95 1.95 0 0 1-1.7-2.9l7.7-13.5z"
        fill={`url(#${uid}-tri)`}
        stroke="#d97706"
        strokeWidth="1.85"
        strokeLinejoin="round"
      />
      <path d="M12 8.7v5.2" stroke="#1e293b" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="12" cy="16.9" r="1.3" fill="#1e293b" />
    </svg>
  );
}

export function SearchModalIcon({ size = 24, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-lens`} cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#e0f2fe" />
          <stop offset="100%" stopColor="#bae6fd" />
        </radialGradient>
        <linearGradient id={`${uid}-rim`} x1="4" y1="4" x2="17" y2="17" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id={`${uid}-handle`} x1="15" y1="15" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#b45309" />
          <stop offset="55%" stopColor="#78350f" />
          <stop offset="100%" stopColor="#451a03" />
        </linearGradient>
      </defs>
      <path d="M14.7 14.7l1.9 1.9" stroke="#d97706" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M16.1 16.1l4.4 4.4" stroke={`url(#${uid}-handle)`} strokeWidth="3.9" strokeLinecap="round" />
      <path d="M16.6 16.6l3.4 3.4" stroke="#f59e0b" strokeOpacity="0.35" strokeWidth="1.1" strokeLinecap="round" />
      <circle cx="10.2" cy="10.2" r="6.7" fill={`url(#${uid}-lens)`} stroke={`url(#${uid}-rim)`} strokeWidth="2.3" />
      <circle cx="10.2" cy="10.2" r="6.7" stroke="#334155" strokeOpacity="0.35" strokeWidth="0.7" />
      <path d="M7.1 7.9a3.9 3.9 0 0 1 4.1-1.2" stroke="#ffffff" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="12.7" cy="12.7" r="0.85" fill="#ffffff" fillOpacity="0.9" />
    </svg>
  );
}

export function ClipboardModalIcon({ size = 24, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-board`} x1="5" y1="4" x2="19" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
      </defs>
      <rect x="4.6" y="4.5" width="14.8" height="17" rx="3" fill={`url(#${uid}-board)`} stroke="#78350f" strokeWidth="1.4" />
      <rect x="6.5" y="6.6" width="11" height="13.2" rx="1.4" fill="#ffffff" />
      <rect x="8.3" y="2.7" width="7.4" height="3.5" rx="1.4" fill="#cbd5e1" stroke="#475569" strokeWidth="1.4" />
      <path d="M8.3 10.6l1.1 1.1 2-2.1" stroke="#16a34a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12.8" y1="10.7" x2="15.8" y2="10.7" stroke="#475569" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M8.3 15.1l1.1 1.1 2-2.1" stroke="#16a34a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12.8" y1="15.2" x2="15.8" y2="15.2" stroke="#475569" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function ScheduleModalIcon({ size = 24, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-face`} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#ffe4e6" />
        </radialGradient>
      </defs>
      <path d="M4.2 6.8a3.2 3.2 0 0 1 4.1-3.1" stroke="#ef4444" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M19.8 6.8a3.2 3.2 0 0 0-4.1-3.1" stroke="#ef4444" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M7.2 19.2l-1.5 1.9M16.8 19.2l1.5 1.9" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="12.8" r="7.4" fill={`url(#${uid}-face)`} stroke="#dc2626" strokeWidth="2" />
      <path d="M12 8.7v4.3l2.9 1.7" stroke="#991b1b" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="12.8" r="1.1" fill="#f59e0b" />
    </svg>
  );
}

export function BirthdayIcon({ size = 22, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-cake`} x1="5" y1="12" x2="19" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="100%" stopColor="#fbbf24" />
        </linearGradient>
        <linearGradient id={`${uid}-icing`} x1="5" y1="10" x2="19" y2="15" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fbcfe8" />
          <stop offset="100%" stopColor="#f472b6" />
        </linearGradient>
      </defs>
      <path d="M12 2.4c1.3 1.4 1.6 2.6 1 3.6a1.4 1.4 0 0 1-2.2-.1c-.5-.8-.2-2.1 1.2-3.5z" fill="#f59e0b" stroke="#ea580c" strokeWidth="0.9" />
      <rect x="10.7" y="6.8" width="2.6" height="4.1" rx="0.9" fill="#93c5fd" stroke="#2563eb" strokeWidth="1.3" />
      <rect x="4.5" y="10.9" width="15" height="9.4" rx="2.6" fill={`url(#${uid}-cake)`} stroke="#d97706" strokeWidth="1.6" />
      <path
        d="M4.5 13.5c0-1.4 1.1-2.6 2.6-2.6h9.8c1.5 0 2.6 1.2 2.6 2.6v.9c-.8.8-1.9.8-2.6 0-.7-.8-1.8-.8-2.5 0-.8.8-1.9.8-2.6 0-.7-.8-1.8-.8-2.5 0-.7.8-1.8.8-2.5 0-.7-.8-1.6-.8-2.3 0v-.9z"
        fill={`url(#${uid}-icing)`}
        stroke="#db2777"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <line x1="3.4" y1="20.7" x2="20.6" y2="20.7" stroke="#b45309" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function NamedayIcon({ size = 22, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-cone`} x1="4" y1="20" x2="14" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#f97316" />
        </linearGradient>
      </defs>
      <path d="M4.1 19.9l4.2-10.7 6.5 6.5-10.7 4.2z" fill={`url(#${uid}-cone)`} stroke="#c2410c" strokeWidth="1.65" strokeLinejoin="round" />
      <path d="M7 12.8l4.2 4.2" stroke="#ec4899" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M13.5 6.8c1-1.9 2.5-2.6 4.1-2.3" stroke="#ec4899" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M16.2 11.1c1.8-.4 3.4.3 4.3 1.7" stroke="#3b82f6" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M15.4 8.9l3.3-1.4" stroke="#10b981" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="11.2" cy="4.8" r="1.2" fill="#a855f7" />
      <circle cx="20.1" cy="7.8" r="1.15" fill="#f59e0b" />
      <circle cx="17.8" cy="15.8" r="1.15" fill="#ec4899" />
    </svg>
  );
}

export function RecurringTaskIcon({ size = 22, className = "modal-vector-icon" }) {
  const uid = useId();
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-pad`} x1="5" y1="4" x2="18" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#eff6ff" />
          <stop offset="100%" stopColor="#dbeafe" />
        </linearGradient>
      </defs>
      <rect x="4.5" y="4.5" width="13.5" height="16.2" rx="2.8" fill={`url(#${uid}-pad)`} stroke="#2563eb" strokeWidth="1.8" />
      <rect x="7.8" y="2.6" width="6.9" height="3.3" rx="1.3" fill="#93c5fd" stroke="#1d4ed8" strokeWidth="1.5" />
      <path d="M7.6 10.3l1 1 1.9-2" stroke="#059669" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12" y1="10.4" x2="15.2" y2="10.4" stroke="#1e40af" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M7.6 14.6l1 1 1.9-2" stroke="#059669" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="12" y1="14.7" x2="14.2" y2="14.7" stroke="#1e40af" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="17.5" cy="17.5" r="4.8" fill="#ffffff" stroke="#10b981" strokeWidth="1.6" />
      <path d="M19.5 16.4a2.6 2.6 0 1 0 .2 2.4" stroke="#059669" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M19.9 14.9v1.8h-1.8" stroke="#059669" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CalendarFieldIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="3.5" y="4.5" width="17" height="16" rx="3.2" fill="#ffffff" stroke="#64748b" strokeWidth="1.8" />
      <path d="M3.5 7.7a3.2 3.2 0 0 1 3.2-3.2h10.6a3.2 3.2 0 0 1 3.2 3.2v2.2h-17V7.7z" fill="#ef4444" stroke="#dc2626" strokeWidth="1.2" />
      <path d="M8 2.8v3.2M16 2.8v3.2" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="9" cy="14.5" r="1.2" fill="#334155" />
      <circle cx="15" cy="14.5" r="1.2" fill="#ef4444" />
    </svg>
  );
}

export function ClockFieldIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="8.8" fill="#ffffff" stroke="#475569" strokeWidth="2" />
      <path d="M12 7.5v4.7l3.2 1.8" stroke="#1e293b" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function BellFieldIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d="M6.5 15.8h11l-1.2-2.2V10a4.3 4.3 0 1 0-8.6 0v3.6l-1.2 2.2z" fill="#fef08a" stroke="#d97706" strokeWidth="2" strokeLinejoin="round" />
      <path d="M10.2 18.6a2 2 0 0 0 3.6 0" stroke="#b45309" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function ViewEyeIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M2.2 12s3.7-6.5 9.8-6.5S21.8 12 21.8 12s-3.7 6.5-9.8 6.5S2.2 12 2.2 12z" fill="#eff6ff" stroke="#3b82f6" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3.1" fill="#2563eb" />
      <circle cx="10.9" cy="10.9" r="0.9" fill="#ffffff" />
    </svg>
  );
}
