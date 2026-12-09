"use client";

import { Brand } from "@/components/Brand";

export default function ProfileError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="graticule flex min-h-dvh items-center justify-center p-6">
      <div className="max-w-lg">
        <Brand />
        <h1 className="mt-8 font-serif text-3xl">GitHub didn&apos;t answer</h1>
        <p className="mt-3 text-muted">It may be busy, or this site&apos;s hourly GitHub limit may be used up. Try again in a minute.</p>
        <button onClick={reset} className="mt-6 rounded-md border border-coast px-4 py-2 text-sm hover:border-brass hover:text-brass">
          Try again
        </button>
      </div>
    </div>
  );
}
