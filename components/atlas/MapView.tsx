"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { hierarchy, treemap, treemapSquarify, type HierarchyRectangularNode } from "d3-hierarchy";
import { select } from "d3-selection";
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { easeCubicInOut } from "d3-ease";
import { interpolateRgb } from "d3-interpolate";
import "d3-transition";
import type { Atlas, FileNode } from "@/lib/atlas";
import { fmtBytes, fmtNum } from "@/lib/format";

type H = HierarchyRectangularNode<FileNode>;
export type ColorMode = "language" | "elevation";
export interface MapHandle {
  flyTo(node: FileNode, instant?: boolean): void;
}

interface Props {
  atlas: Atlas;
  focus: FileNode;
  selected: FileNode | null;
  hiLang: string | null;
  colorMode: ColorMode;
  onFocus: (n: FileNode) => void;
  onOpen: (n: FileNode) => void;
  ref?: Ref<MapHandle>;
}

const SEA = "#09101a";
const COAST = "#2a3749";
const BRASS = "#e0b463";
const land = interpolateRgb("#111a27", "#2b3a50");
// Hypsometric tints: shallow folders are lowlands, deep nesting climbs toward snow.
const ELEVATION = ["#2e6f6a", "#3f8a64", "#7ea45a", "#b9b362", "#d3a05c", "#c97c59", "#b5655e", "#d9d2c5"];
const elevation = (depth: number) => ELEVATION[Math.min(depth - 1, ELEVATION.length - 1)] ?? ELEVATION[0];
const TINY = 30;
const padAt = (depth: number) => Math.max(0.15, 5 * 0.62 ** depth);
const band = (w: number, h: number) => Math.min(w, h) * 0.06; // px²: folders smaller than this are drawn as a single tinted block
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const reducedMotion = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function MapView({ atlas, focus, selected, hiLang, colorMode, onFocus, onOpen, ref }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const miniViewRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef<HTMLSpanElement>(null);

  // Everything the render loop reads lives in one mutable ref: no React renders while flying.
  const sRef = useRef({
    root: null as H | null,
    byNode: new Map<FileNode, H>(),
    W: 0,
    H: 0,
    dpr: 1,
    t: zoomIdentity as ZoomTransform,
    startT: zoomIdentity as ZoomTransform,
    zoom: null as ZoomBehavior<HTMLCanvasElement, unknown> | null,
    hover: null as H | null,
    frame: 0,
    serif: "serif",
    mono: "monospace",
    sans: "sans-serif",
    props: { focus, selected, hiLang, colorMode, onFocus, onOpen },
  });
  const s = sRef.current; // render-loop state; never read for JSX
  useLayoutEffect(() => {
    s.props = { focus, selected, hiLang, colorMode, onFocus, onOpen };
  });

  const color = (n: FileNode) => (s.props.colorMode === "elevation" ? elevation(n.depth) : n.lang.color);

  function fitTransform(h: H) {
    if (h === s.root) return zoomIdentity;
    const w = h.x1 - h.x0, hh = h.y1 - h.y0;
    const k = Math.min(s.W / w, s.H / hh) * 0.92;
    return zoomIdentity.translate(s.W / 2 - k * (h.x0 + w / 2), s.H / 2 - k * (h.y0 + hh / 2)).scale(k);
  }

  function flyTo(node: FileNode, instant = false) {
    const h = s.byNode.get(node);
    const canvas = canvasRef.current;
    if (!h || !canvas || !s.zoom) return;
    const sel = select(canvas);
    sel.interrupt();
    if (instant || reducedMotion()) sel.call(s.zoom.transform, fitTransform(h));
    else sel.transition().duration(950).ease(easeCubicInOut).call(s.zoom.transform, fitTransform(h));
  }
  useImperativeHandle(ref, () => ({ flyTo }));

  function request() {
    if (!s.frame) s.frame = requestAnimationFrame(() => ((s.frame = 0), draw()));
  }

  function draw() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !s.root) return;
    const { t, W, H: VH } = s;
    const { hiLang, selected } = s.props;
    ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, W, VH);

    // Graticule anchored to the world, spaced ~80–160px whatever the zoom.
    const step = 80 * 2 ** Math.ceil(Math.log2(1 / t.k));
    const px = step * t.k;
    ctx.strokeStyle = "rgba(135,148,167,0.05)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = ((t.x % px) + px) % px; x < W; x += px) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, VH);
    }
    for (let y = ((t.y % px) + px) % px; y < VH; y += px) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    const box = (n: H) => {
      const x = t.applyX(n.x0), y = t.applyY(n.y0);
      return [x, y, t.applyX(n.x1) - x, t.applyY(n.y1) - y] as const;
    };
    const dim = (n: FileNode) => hiLang !== null && n.lang.name !== hiLang;

    const paint = (n: H) => {
      const [x, y, w, h] = box(n);
      if (x > W || y > VH || x + w < 0 || y + h < 0 || w * h < 0.15) return;
      const d = n.data;
      if (!d.isDir) {
        ctx.globalAlpha = dim(d) ? 0.1 : 0.92;
        ctx.fillStyle = color(d);
        ctx.fillRect(x, y, w, h);
        return;
      }
      if (n !== s.root && w * h < TINY) {
        ctx.globalAlpha = dim(d) ? 0.08 : 0.6;
        ctx.fillStyle = color(d);
        ctx.fillRect(x, y, w, h);
        return;
      }
      ctx.globalAlpha = 1;
      if (n !== s.root) {
        ctx.fillStyle = land(Math.min(d.depth / 7, 1));
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = COAST;
        ctx.lineWidth = d.depth === 1 ? 1.25 : 0.75;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
      n.children?.forEach(paint);
    };
    paint(s.root);
    ctx.globalAlpha = 1;

    // Labels: folder names written across their regions like territories, fading in as a
    // region grows and out once you're inside it; file names only when there's room.
    ctx.textBaseline = "middle";
    const label = (n: H) => {
      const [x, y, w, h] = box(n);
      if (x > W || y > VH || x + w < 0 || y + h < 0 || w < 36 || h < 12) return;
      const d = n.data;
      if (d.isDir) {
        if (n !== s.root && w * h >= TINY) {
          const k = t.k;
          const childNamed = n.children!.some(
            (c) => (c.x1 - c.x0) * k >= (c.children ? 110 : 64) && (c.y1 - c.y0) * k >= (c.children ? 34 : 18),
          );
          ctx.globalAlpha = dim(d) ? 0.35 : 1;
          ctx.strokeStyle = "rgba(9,16,26,0.9)";
          if (childNamed) {
            // Sub-regions carry their own names: this one moves into its header band.
            const size = Math.min(band(w, h) * 0.72, d.depth === 1 ? 15 : 13);
            if (size >= 8.5 && w > 60) {
              ctx.font = `${d.depth === 1 ? 600 : 500} ${size}px ${s.sans}`;
              ctx.textAlign = "left";
              let text = d.name;
              while (text.length > 3 && ctx.measureText(text).width > w - 14) text = text.slice(0, -2);
              if (text !== d.name) text += "…";
              ctx.fillStyle = d.depth === 1 ? "#ece6d6" : "rgba(236,230,214,0.72)";
              ctx.fillText(text, x + Math.max(5, padAt(d.depth) * t.k), y + band(w, h) * 0.55);
            }
          } else {
            // A region at reading size: its name written across it, map-style.
            const a = smooth(56, 120, Math.min(w, h * 2.2)) * (1 - smooth(0.75, 1.4, Math.max(w / W, h / VH)));
            const size = Math.max(11, Math.min(d.depth === 1 ? 34 : 26, h * 0.3, (w * 1.5) / Math.max(d.name.length, 3)));
            ctx.font = `italic 400 ${size}px ${s.serif}`;
            if (a > 0.03 && ctx.measureText(d.name).width < w - 10) {
              ctx.textAlign = "center";
              ctx.globalAlpha *= a;
              ctx.lineWidth = Math.max(2.5, size / 6);
              ctx.strokeText(d.name, x + w / 2, y + h / 2);
              ctx.fillStyle = "#ece6d6";
              ctx.fillText(d.name, x + w / 2, y + h / 2);
            }
          }
        }
        n.children?.forEach(label);
      } else if (w > 64 && h > 18) {
        ctx.font = `500 11px ${s.mono}`;
        ctx.textAlign = "left";
        ctx.globalAlpha = smooth(64, 110, w) * (dim(d) ? 0.3 : 0.95);
        let text = d.name;
        const max = w - 10;
        if (ctx.measureText(text).width > max) {
          while (text.length > 2 && ctx.measureText(text + "…").width > max) text = text.slice(0, -1);
          text += "…";
        }
        ctx.fillStyle = "rgba(9,16,26,0.82)";
        ctx.fillText(text, x + 5, y + 10);
      }
    };
    label(s.root);
    ctx.globalAlpha = 1;

    const outline = (n: H | undefined | null, stroke: string, width: number) => {
      if (!n) return;
      const [x, y, w, h] = box(n);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.strokeRect(x, y, Math.max(w, 2), Math.max(h, 2));
    };
    if (s.hover) {
      if (s.hover.parent && s.hover.parent !== s.root) outline(s.hover.parent, "rgba(224,180,99,0.35)", 1);
      outline(s.hover, "rgba(236,230,214,0.9)", 1.5);
    }
    if (selected) {
      // Dark halo under the brass so the selection reads on every language colour.
      outline(s.byNode.get(selected), "rgba(9,16,26,0.95)", 5);
      outline(s.byNode.get(selected), BRASS, 2);
    }

    // Scale: how many bytes the 12×12 px legend square stands for at this zoom.
    if (scaleRef.current && s.root.value) {
      const bytesPerPx2 = (s.root.value ?? 0) / (s.W * s.H * t.k * t.k);
      scaleRef.current.textContent = `≈ ${fmtBytes(bytesPerPx2 * 144)}`;
    }
    // Minimap viewport.
    const mv = miniViewRef.current, mini = miniRef.current;
    if (mv && mini) {
      const r = mini.clientWidth / s.W;
      const x0 = Math.max(0, t.invertX(0)), y0 = Math.max(0, t.invertY(0));
      const x1 = Math.min(s.W, t.invertX(s.W)), y1 = Math.min(s.H, t.invertY(s.H));
      Object.assign(mv.style, {
        left: `${x0 * r}px`, top: `${y0 * r}px`,
        width: `${Math.max(2, (x1 - x0) * r)}px`, height: `${Math.max(2, (y1 - y0) * r)}px`,
        opacity: t.k > 1.05 ? "1" : "0",
      });
    }
  }

  function drawMini() {
    const mini = miniRef.current;
    const ctx = mini?.getContext("2d");
    if (!ctx || !s.root || !mini) return;
    const w = 168, h = Math.round((168 * s.H) / s.W);
    mini.width = w * s.dpr;
    mini.height = h * s.dpr;
    mini.style.height = `${h}px`;
    ctx.setTransform((w / s.W) * s.dpr, 0, 0, (h / s.H) * s.dpr, 0, 0);
    ctx.fillStyle = SEA;
    ctx.fillRect(0, 0, s.W, s.H);
    const r = (w * h) / (s.W * s.H);
    const walk = (n: H) => {
      const a = (n.x1 - n.x0) * (n.y1 - n.y0) * r;
      if (a < 0.3) return;
      if (n.children && n !== s.root && a < 12) {
        ctx.globalAlpha = 0.65;
        ctx.fillStyle = color(n.data);
        ctx.fillRect(n.x0, n.y0, n.x1 - n.x0, n.y1 - n.y0);
        return;
      }
      if (!n.children) {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = color(n.data);
        ctx.fillRect(n.x0, n.y0, n.x1 - n.x0, n.y1 - n.y0);
      }
      n.children?.forEach(walk);
    };
    walk(s.root);
    ctx.globalAlpha = 1;
  }

  function pick(px: number, py: number): H | null {
    if (!s.root) return null;
    const { t } = s;
    const wx = t.invertX(px), wy = t.invertY(py);
    if (wx < 0 || wy < 0 || wx > s.W || wy > s.H) return null;
    let n = s.root;
    outer: while (n.children) {
      if (n !== s.root && (n.x1 - n.x0) * (n.y1 - n.y0) * t.k * t.k < TINY) break;
      for (const c of n.children)
        if (wx >= c.x0 && wx < c.x1 && wy >= c.y0 && wy < c.y1) {
          n = c;
          continue outer;
        }
      break;
    }
    return n;
  }

  /** The deepest folder that fills most of the screen: what breadcrumbs call "here". */
  function focusFromView(): FileNode {
    let n = s.root!;
    const cx = s.t.invertX(s.W / 2), cy = s.t.invertY(s.H / 2);
    outer: while (n.children) {
      for (const c of n.children) {
        if (!c.children || !(cx >= c.x0 && cx < c.x1 && cy >= c.y0 && cy < c.y1)) continue;
        // Visible part of the region must cover at least half the screen.
        const vw = Math.min(s.W, s.t.applyX(c.x1)) - Math.max(0, s.t.applyX(c.x0));
        const vh = Math.min(s.H, s.t.applyY(c.y1)) - Math.max(0, s.t.applyY(c.y0));
        if (vw * vh >= s.W * s.H * 0.5) {
          n = c;
          continue outer;
        }
      }
      break;
    }
    return n.data;
  }

  // Layout + zoom wiring. Re-runs only when the atlas itself changes.
  useEffect(() => {
    const wrap = wrapRef.current!, canvas = canvasRef.current!;
    const css = getComputedStyle(document.body);
    s.serif = css.getPropertyValue("--font-spectral").trim() || "serif";
    s.mono = css.getPropertyValue("--font-geist-mono").trim() || "monospace";
    s.sans = css.getPropertyValue("--font-geist-sans").trim() || "sans-serif";

    const layout = () => {
      const { width, height } = wrap.getBoundingClientRect();
      if (width < 10 || height < 10) return;
      s.W = width;
      s.H = height;
      s.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * s.dpr;
      canvas.height = height * s.dpr;
      const root = hierarchy(atlas.root, (d) => d.children)
        .sum((d) => (d.isDir ? 0 : Math.max(d.size, 1)))
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
      const pad = (n: H) => (n.depth === 0 ? 2 : padAt(n.depth));
      s.root = treemap<FileNode>()
        .tile(treemapSquarify.ratio(1.2))
        .size([width, height])
        .paddingOuter(pad)
        // A header band proportional to each folder, so its name always has room at any zoom.
        .paddingTop((n) => (n.depth === 0 ? 2 : Math.max(pad(n), band(n.x1 - n.x0, n.y1 - n.y0))))
        .paddingInner((n) => Math.max(0.08, 1.6 * 0.6 ** n.depth))
        .round(false)(root);
      s.byNode = new Map(s.root.descendants().map((n) => [n.data, n]));
      drawMini();
      flyTo(s.props.focus, true);
      request();
    };

    s.zoom = d3zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.6, 200000])
      .clickDistance(4)
      .on("start", (e) => (s.startT = e.transform))
      .on("zoom", (e) => ((s.t = e.transform), request()))
      .on("end", (e) => {
        // Programmatic flights set focus themselves; a click that didn't move changes nothing.
        if (!e.sourceEvent || e.transform === s.startT) return;
        const f = focusFromView();
        if (f !== s.props.focus) s.props.onFocus(f);
      });
    const sel = select(canvas).call(s.zoom).on("dblclick.zoom", null);

    const tip = tipRef.current!;
    sel.on("mousemove.tip", (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const h = pick(px, py);
      if (h !== s.hover) {
        s.hover = h;
        request();
        if (h && h !== s.root) {
          const d = h.data;
          tip.innerHTML = "";
          const name = document.createElement("div");
          name.className = "font-mono text-[12px] text-ink";
          name.textContent = d.path || d.name;
          const meta = document.createElement("div");
          meta.className = "mt-0.5 text-[11px] text-muted";
          meta.textContent = d.isDir
            ? `${fmtBytes(d.size)} · ${fmtNum(d.files)} files · mostly ${d.lang.name}`
            : d.submodule
              ? "Submodule (another repository)"
              : `${fmtBytes(d.size)} · ${d.lang.name}`;
          tip.append(name, meta);
        }
      }
      tip.style.opacity = h && h !== s.root ? "1" : "0";
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.transform = `translate(${Math.min(px + 14, s.W - tw - 8)}px, ${py + 18 + th > s.H ? py - th - 12 : py + 18}px)`;
    });
    sel.on("mouseleave.tip", () => {
      s.hover = null;
      tip.style.opacity = "0";
      request();
    });
    sel.on("click", (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const h = pick(e.clientX - r.left, e.clientY - r.top);
      if (!h || h === s.root) return;
      // A readable file opens directly; otherwise step one level below "here".
      const [w, hh] = [(h.x1 - h.x0) * s.t.k, (h.y1 - h.y0) * s.t.k];
      if (!h.data.isDir && w > 36 && hh > 12) return s.props.onOpen(h.data);
      const here = s.byNode.get(s.props.focus);
      let step: H = h;
      while (step.parent && step.parent !== here && step.depth > (here?.depth ?? 0) + 1) step = step.parent;
      if (step === here) return;
      if (step.data.isDir) {
        flyTo(step.data);
        s.props.onFocus(step.data);
      } else s.props.onOpen(step.data);
    });

    const ro = new ResizeObserver(layout);
    ro.observe(wrap);
    document.fonts?.ready.then(request);
    return () => {
      ro.disconnect();
      sel.on(".zoom", null).on(".tip", null).on("click", null);
      cancelAnimationFrame(s.frame);
      s.frame = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atlas]);

  // Visual props changed: redraw (and repaint the minimap for colour changes).
  useEffect(() => {
    drawMini();
    request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorMode, hiLang, selected]);

  function onMini(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.buttons !== 1 && e.type !== "pointerdown") return;
    const r = e.currentTarget.getBoundingClientRect();
    const wx = ((e.clientX - r.left) / r.width) * s.W, wy = ((e.clientY - r.top) / r.height) * s.H;
    const k = Math.max(s.t.k, 1);
    select(canvasRef.current!).call(s.zoom!.transform, zoomIdentity.translate(s.W / 2 - k * wx, s.H / 2 - k * wy).scale(k));
    s.props.onFocus(focusFromView());
  }

  return (
    <div ref={wrapRef} className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full cursor-pointer touch-none"
        role="img"
        aria-label="Treemap of the repository. Use the index view or Fly to search for a keyboard-friendly list."
      />
      <div
        ref={tipRef}
        className="pointer-events-none absolute left-0 top-0 max-w-[min(420px,80%)] rounded-md border border-coast bg-land/95 px-2.5 py-1.5 opacity-0 shadow-lg shadow-black/40 transition-opacity duration-100"
      />
      <div className="pointer-events-none absolute bottom-3 right-3 hidden flex-col items-end gap-2 sm:flex">
        <div className="relative overflow-hidden rounded border border-coast/80 bg-sea shadow-lg shadow-black/40">
          <canvas
            ref={miniRef}
            className="pointer-events-auto block w-[168px] cursor-crosshair touch-none"
            onPointerDown={onMini}
            onPointerMove={onMini}
            aria-label="Minimap: click to move the view"
          />
          <div ref={miniViewRef} className="pointer-events-none absolute border border-brass/90 bg-brass/10" />
        </div>
        <div className="flex items-center gap-1.5 rounded bg-sea/80 px-1.5 py-0.5 text-[11px] text-muted">
          <span className="inline-block h-3 w-3 border border-muted/70" />
          <span ref={scaleRef} />
        </div>
      </div>
    </div>
  );
}
