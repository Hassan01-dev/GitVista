"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseOwnerInput, parseRepoInput, repoHref } from "@/lib/parse";

export function RepoInput({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  function go(e: React.FormEvent) {
    e.preventDefault();
    const ref = parseRepoInput(value);
    const person = ref ? null : parseOwnerInput(value);
    if (person) return router.push(`/${encodeURIComponent(person)}`);
    if (!ref) {
      setError("Paste a GitHub link like github.com/owner/repository, a username, or just owner/repository.");
      return;
    }
    router.push(repoHref(ref.owner, ref.repo, ref.rest));
  }

  return (
    <form onSubmit={go} className="w-full">
      <div
        className={`flex rounded-lg border bg-land transition-colors focus-within:border-brass/60 ${
          error ? "border-red-400/50" : "border-coast"
        }`}
      >
        <input
          value={value}
          onChange={(e) => (setValue(e.target.value), setError(""))}
          placeholder="github.com/owner/repository or github.com/username"
          aria-label="GitHub repository or profile link"
          aria-invalid={!!error}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          className={`min-w-0 flex-1 bg-transparent px-4 font-mono text-ink placeholder:text-muted/60 outline-none ${
            compact ? "py-2 text-sm" : "py-3.5 text-[15px]"
          }`}
        />
        <button
          type="submit"
          className={`m-1 rounded-md bg-brass font-medium text-sea hover:bg-[#ebc57f] active:translate-y-px ${
            compact ? "px-3 text-sm" : "px-5"
          }`}
        >
          Open
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-300">{error}</p>}
    </form>
  );
}
