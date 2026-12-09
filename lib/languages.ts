// Extension -> language with a map colour. Based on GitHub Linguist colours, a few
// lightened so they stay readable on the dark chart.

export interface Lang {
  name: string;
  color: string;
}

const L = (name: string, color: string): Lang => ({ name, color });

const TS = L("TypeScript", "#3178c6");
const JS = L("JavaScript", "#f1e05a");
const PY = L("Python", "#4B8BBE");
const RB = L("Ruby", "#CC342D");
const MD = L("Markdown", "#6E8FD6");
const JSON_ = L("JSON", "#A89A6A");
const YAML = L("YAML", "#D2586B");
const SH = L("Shell", "#89e051");
const C = L("C", "#7FB3C8");
const CPP = L("C++", "#f34b7d");
const HTML = L("HTML", "#e34c26");
const CSS = L("CSS", "#8E6CD8");
const SCSS = L("SCSS", "#c6538c");
const IMG = L("Image", "#B48EAD");
const FONT = L("Font", "#7A7F8C");
const DATA = L("Data", "#5F7A8A");
const CONF = L("Config", "#6C7A89");
const ERB = L("ERB", "#E07A5F");
const MEDIA = L("Media", "#8C6F9E");

export const OTHER = L("Other", "#475266");
export const SUBMODULE = L("Submodule", "#3A4456");

const BY_EXT: Record<string, Lang> = {
  ts: TS, tsx: TS, mts: TS, cts: TS,
  js: JS, jsx: JS, mjs: JS, cjs: JS,
  py: PY, pyi: PY, pyx: PY,
  rb: RB, rake: RB, gemspec: RB, ru: RB,
  erb: ERB, haml: ERB,
  go: L("Go", "#00ADD8"),
  rs: L("Rust", "#dea584"),
  java: L("Java", "#b07219"),
  kt: L("Kotlin", "#A97BFF"), kts: L("Kotlin", "#A97BFF"),
  swift: L("Swift", "#F05138"),
  c: C, h: C,
  cc: CPP, cpp: CPP, cxx: CPP, hpp: CPP, hh: CPP,
  cs: L("C#", "#2DA44E"),
  m: L("Objective-C", "#438eff"), mm: L("Objective-C", "#438eff"),
  php: L("PHP", "#7A86B8"),
  dart: L("Dart", "#00B4AB"),
  scala: L("Scala", "#c22d40"),
  ex: L("Elixir", "#9B6BC4"), exs: L("Elixir", "#9B6BC4"),
  erl: L("Erlang", "#B83998"),
  hs: L("Haskell", "#8E7CC3"),
  clj: L("Clojure", "#db5855"), cljs: L("Clojure", "#db5855"),
  lua: L("Lua", "#6C83E8"),
  r: L("R", "#198CE7"),
  jl: L("Julia", "#a270ba"),
  zig: L("Zig", "#ec915c"),
  vue: L("Vue", "#41b883"),
  svelte: L("Svelte", "#ff3e00"),
  astro: L("Astro", "#FF5A03"),
  html: HTML, htm: HTML,
  css: CSS, scss: SCSS, sass: SCSS, less: L("Less", "#5A7CC0"),
  md: MD, mdx: L("MDX", "#FCB32C"), markdown: MD, rst: L("reStructuredText", "#8DA2C8"), txt: L("Text", "#7D8796"),
  json: JSON_, jsonc: JSON_, json5: JSON_,
  yml: YAML, yaml: YAML,
  toml: L("TOML", "#C2703D"),
  xml: L("XML", "#3A8DDE"),
  sh: SH, bash: SH, zsh: SH, fish: SH,
  ps1: L("PowerShell", "#5391FE"),
  sql: L("SQL", "#e38c00"),
  graphql: L("GraphQL", "#e10098"), gql: L("GraphQL", "#e10098"),
  proto: L("Protocol Buffers", "#5C9E9E"),
  png: IMG, jpg: IMG, jpeg: IMG, gif: IMG, webp: IMG, svg: IMG, ico: IMG, avif: IMG, bmp: IMG,
  woff: FONT, woff2: FONT, ttf: FONT, otf: FONT, eot: FONT,
  mp4: MEDIA, webm: MEDIA, mov: MEDIA, mp3: MEDIA, wav: MEDIA, ogg: MEDIA,
  pdf: L("PDF", "#B0544F"),
  csv: DATA, tsv: DATA, snap: L("Snapshot", "#5E6B7D"),
  lock: L("Lockfile", "#4F5868"),
  ini: CONF, cfg: CONF, conf: CONF, env: CONF, editorconfig: CONF, gitignore: CONF, gitattributes: CONF,
  po: L("Gettext", "#7E8C6A"), mo: L("Gettext", "#7E8C6A"),
  ipynb: L("Jupyter", "#DA5B0B"),
  tf: L("HCL", "#844FBA"),
  dts: L("Devicetree", "#9C8F6B"), dtsi: L("Devicetree", "#9C8F6B"),
};

const BY_NAME: Record<string, Lang> = {
  dockerfile: L("Dockerfile", "#5C8FA8"),
  makefile: L("Makefile", "#6FA34A"),
  gemfile: RB, rakefile: RB, "gemfile.lock": L("Lockfile", "#4F5868"),
  license: L("Text", "#7D8796"), readme: MD,
  kconfig: L("Kconfig", "#6C7A89"), kbuild: L("Makefile", "#6FA34A"),
};

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i <= 0 ? (name.startsWith(".") ? name.slice(1).toLowerCase() : "") : name.slice(i + 1).toLowerCase();
}

export function langOf(name: string): Lang {
  return BY_NAME[name.toLowerCase()] ?? BY_EXT[extOf(name)] ?? OTHER;
}

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "ico", "avif", "bmp"]);
const BINARY_EXT = new Set([
  "woff", "woff2", "ttf", "otf", "eot", "zip", "gz", "tgz", "jar", "pdf", "mp4", "mp3", "wav",
  "webm", "mov", "exe", "dll", "so", "dylib", "bin", "wasm", "pyc", "class", "o", "a", "mo", "psd",
]);
export const isImage = (name: string) => IMAGE_EXT.has(extOf(name));
export const isBinary = (name: string) => BINARY_EXT.has(extOf(name));
