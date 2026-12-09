/** GitHub avatar, or initials for commits whose author has no GitHub account. */
export function Avatar({ src, name, size = 22 }: { src: string | null; name: string; size?: number }) {
  if (!src)
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full bg-land-2 text-[10px] text-muted"
        style={{ width: size, height: size }}
        aria-hidden
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
    );
  const url = new URL(src);
  url.searchParams.set("s", String(size * 2));
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url.toString()} alt="" width={size} height={size} className="shrink-0 rounded-full bg-land-2" loading="lazy" />;
}
