import Link from "next/link";

/** Compass-lens mark: a ring with a brass north needle. */
export function Mark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeOpacity=".45" />
      <circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" strokeOpacity=".2" />
      <path d="M12 3.5 14 12h-4z" fill="#E0B463" />
      <path d="M12 20.5 10 12h4z" fill="currentColor" fillOpacity=".35" />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2 text-ink hover:text-white shrink-0">
      <Mark />
      <span className="font-medium tracking-tight">RepoScope</span>
    </Link>
  );
}
