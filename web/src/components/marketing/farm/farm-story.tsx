"use client";

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Anchor, FarmScene } from "./scene";

export type Tone = "success" | "warning" | "destructive" | "blue" | "brown";
type Cell = string | { text: string; tone: Tone; chip?: string };
/** An example of what the platform records, shown as a small table. */
type Example = { caption: string; head?: readonly string[]; rows: readonly (readonly Cell[])[] };
type Step = { title: string; text: string; example: Example; tags: readonly { anchor: Anchor; text: string; tone: Tone; chip?: string }[] };

const FILL: Record<Tone, string> = { success: "bg-success", warning: "bg-warning", destructive: "bg-destructive", blue: "bg-brand-accent", brown: "bg-amber-700" };

/**
 * Landing page opening: the hero, then four steps, each with an example
 * record, over a 3D farm that changes as the visitor scrolls. The server sends
 * a version with still pictures; it stays that way for visitors who prefer less
 * motion and on weak devices or slow connections. Elsewhere the 3D code is
 * loaded after the page.
 */
export function FarmStory({ hero, steps, labels }: { hero: React.ReactNode; steps: readonly Step[]; labels: { pause: string; play: string; start: string; steps: string } }) {
  const capable = useSyncExternalStore(watchMotion, canRun3d, () => false);
  const wide = useSyncExternalStore(watchWidth, isWide, () => true);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [paused, setPaused] = useState(false);
  const [active, setActive] = useState(0);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<FarmScene>(null);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  const tags = useRef(new Map<Anchor, HTMLElement>());
  const live = capable && !failed;
  const count = steps.length;

  useEffect(() => {
    const sectionEl = section.current;
    const stageEl = stage.current;
    const canvasEl = canvas.current;
    if (!live || !sectionEl || !stageEl || !canvasEl) return;
    let stopped = false;

    const progress = () => {
      const length = sectionEl.offsetHeight - stageEl.offsetHeight;
      const y = stageEl.getBoundingClientRect().top - sectionEl.getBoundingClientRect().top;
      return Math.min(1, Math.max(0, y / Math.max(1, length))) * count;
    };
    const onScroll = () => {
      const p = progress();
      scene.current?.setProgress(p);
      setActive(Math.round(p));
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "mouse") scene.current?.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    };
    const observer = new IntersectionObserver(([entry]) => scene.current?.setVisible(entry.isIntersecting));

    const load = async () => {
      try {
        const { createFarmScene } = await import("./scene");
        if (!stopped) setLoaded(0.1);
        const made = await createFarmScene(canvasEl, {
          text: wide ? "left" : "below",
          space: (step) => panels.current[step]?.offsetTop ?? stageEl.clientHeight * 0.6,
          onAnchor: (name, x, y, show) => {
            const el = tags.current.get(name);
            if (!el) return;
            el.style.opacity = String(show);
            el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
          },
          lowPower: !wide,
          onProgress: (share) => setLoaded((was) => Math.max(was, 0.1 + share * 0.85)),
          onReady: () => {
            setLoaded(1);
            setReady(true);
          },
          onLost: () => setFailed(true),
        });
        if (stopped) return made.dispose();
        scene.current = made;
        made.setProgress(progress(), true);
        observer.observe(sectionEl);
      } catch {
        // No 3D after all: the still pictures take over.
        if (!stopped) setFailed(true);
      }
    };
    const timer = window.setTimeout(() => void load(), 200);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    sectionEl.addEventListener("pointermove", onPointer);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      sectionEl.removeEventListener("pointermove", onPointer);
      scene.current?.dispose();
      scene.current = null;
      setReady(false);
      setLoaded(0);
    };
  }, [live, wide, count]);

  const togglePaused = () => {
    scene.current?.setPaused(!paused);
    setPaused(!paused);
  };
  const goTo = (step: number) => {
    const el = section.current;
    const stageEl = stage.current;
    if (!el || !stageEl) return;
    const top = el.getBoundingClientRect().top + window.scrollY - (window.innerHeight - stageEl.offsetHeight);
    window.scrollTo({ top: top + ((el.offsetHeight - stageEl.offsetHeight) * step) / count, behavior: "smooth" });
  };

  if (!live) {
    return (
      <section className="border-b bg-accent">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
          <Still index={0} eager className="rounded-xl lg:order-2" />
          {hero}
        </div>
        <ol className="mx-auto grid max-w-6xl gap-4 px-4 pb-12 sm:px-6 md:grid-cols-2">
          {steps.map((step, i) => (
            <li key={step.title} className="overflow-hidden rounded-xl border bg-card">
              <Still index={i + 1} />
              <div className="p-4">
                <StepText step={step} />
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section ref={section} className="relative h-[calc(340svh-4rem)] border-b bg-accent">
      <div ref={stage} aria-busy={!ready} className={cn("sticky top-16 h-[calc(100svh-4rem)] overflow-hidden", !ready && "cursor-progress")}>
        {ready ? null : (
          <div aria-hidden className="absolute inset-0 overflow-hidden">
            {/* The still picture slowly drifts and dims while the 3D loads, so the page looks alive but not yet started. */}
            {/* eslint-disable-next-line @next/next/no-img-element -- plain background picture while the 3D loads */}
            <img src="/landing/farm-0.webp" alt="" className="farm-waiting absolute inset-0 size-full object-cover" />
            <div className="farm-sheen absolute inset-0" />
          </div>
        )}
        <div
          aria-hidden
          className={cn("absolute inset-x-0 top-0 z-10 h-1 bg-black/10 transition-opacity duration-700", ready && "opacity-0")}
        >
          <div className="h-full origin-left bg-sky-400 shadow-[0_0_10px_rgb(56_189_248)] transition-transform duration-500 ease-out" style={{ transform: `scaleX(${loaded})` }} />
        </div>
        <LoadRing share={loaded} done={ready} />
        {/* A lost or replaced 3D context cannot be used again: a new size class gets a new canvas. */}
        <canvas key={String(wide)} ref={canvas} aria-hidden className={cn("absolute inset-0 size-full transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")} />

        <div aria-hidden className="pointer-events-none absolute inset-0">
          {steps.flatMap((step) =>
            step.tags.map((tag) => (
              <span
                key={tag.anchor}
                ref={(el) => {
                  if (el) tags.current.set(tag.anchor, el);
                  else tags.current.delete(tag.anchor);
                }}
                className="absolute top-0 left-0 flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs font-semibold whitespace-nowrap text-primary tabular-nums opacity-0 shadow-sm"
              >
                <Chip tone={tag.tone} text={tag.chip} />
                {tag.text}
              </span>
            )),
          )}
        </div>

        <div className="pointer-events-none absolute inset-0 mx-auto max-w-6xl">
          {[null, ...steps].map((step, i) => (
            <div
              key={i}
              ref={(el) => {
                panels.current[i] = el;
              }}
              inert={active !== i}
              className={cn(
                "absolute inset-x-3 bottom-14 rounded-xl border bg-card p-4 shadow-sm transition-opacity duration-300 sm:inset-x-6 sm:p-6 lg:top-1/2 lg:right-auto lg:bottom-auto lg:w-[25rem] lg:-translate-y-1/2",
                active === i ? "pointer-events-auto opacity-100" : "opacity-0",
              )}
            >
              {step ? <StepText step={step} large /> : hero}
            </div>
          ))}
        </div>

        <div className="absolute inset-x-3 bottom-2 flex items-center justify-between sm:inset-x-6">
          <nav aria-label={labels.steps} className={cn("flex items-center rounded-full border bg-card px-1.5 transition-opacity", !ready && "pointer-events-none animate-pulse opacity-60")}>
            {[labels.start, ...steps.map((s) => s.title)].map((title, i) => (
              <button
                key={title}
                type="button"
                onClick={() => goTo(i)}
                aria-label={title}
                title={title}
                aria-current={active === i ? "step" : undefined}
                className="flex size-9 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-brand-accent"
              >
                <span className={cn("h-2.5 rounded-full transition-all", active === i ? "w-6 bg-brand-accent" : "w-2.5 bg-muted-foreground/40")} />
              </button>
            ))}
          </nav>
          <Button type="button" variant="outline" size="icon" className="bg-card" onClick={togglePaused} aria-label={paused ? labels.play : labels.pause} title={paused ? labels.play : labels.pause}>
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** A ring that fills as the 3D files arrive, over the part of the farm where the story plays. */
function LoadRing({ share, done }: { share: number; done: boolean }) {
  const r = 22;
  const length = 2 * Math.PI * r;
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-[22%] left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 lg:top-[30%] lg:left-[68%]",
        done ? "opacity-0" : "opacity-100",
      )}
    >
      <div className="flex size-16 bg-card/80 items-center justify-center rounded-full border border-white/40">
        <svg viewBox="0 0 56 56" className="size-14 -rotate-90">
          <circle cx="28" cy="28" r={r} fill="none" strokeWidth="4" className="stroke-white/30" />
          <circle
            cx="28"
            cy="28"
            r={r}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            className="stroke-sky-400 transition-[stroke-dashoffset] duration-500 ease-out"
            strokeDasharray={length}
            strokeDashoffset={length * (1 - share)}
          />
        </svg>
        <span className="absolute size-2.5 animate-ping rounded-full bg-sky-400" />
      </div>
    </div>
  );
}

function Still({ index, eager = false, className }: { index: number; eager?: boolean; className?: string }) {
  return (
    <Image
      src={`/landing/farm-${index}.webp`}
      alt=""
      width={960}
      height={720}
      unoptimized
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      className={cn("h-auto w-full", className)}
    />
  );
}

function Chip({ tone, text }: { tone: Tone; text?: string }) {
  return text ? (
    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white", FILL[tone])}>{text}</span>
  ) : (
    <span className={cn("size-2.5 shrink-0 rounded-full", FILL[tone])} aria-hidden />
  );
}

function StepText({ step, large = false }: { step: Step; large?: boolean }) {
  const { caption, head, rows } = step.example;
  return (
    <>
      <h2 className={cn("font-semibold tracking-tight text-primary text-balance", large ? "text-xl lg:text-2xl" : "text-base")}>{step.title}</h2>
      <p className={cn("mt-1.5 text-sm leading-relaxed text-muted-foreground text-pretty", large && "lg:text-base [@media(max-height:620px)]:hidden")}>{step.text}</p>
      <div className="mt-3 overflow-hidden rounded-lg border">
        <table className="w-full text-sm tabular-nums max-[380px]:text-xs">
          <caption className="border-b bg-muted px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground">{caption}</caption>
          {head ? (
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                {head.map((h) => (
                  <th key={h} scope="col" className="px-2.5 py-1.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {rows.map((row, r) => (
              <tr key={r} className="border-b last:border-0">
                {row.map((cell, c) => {
                  const content = typeof cell === "string" ? cell : (
                    <span className="flex items-center gap-2">
                      <Chip tone={cell.tone} text={cell.chip} />
                      {cell.text}
                    </span>
                  );
                  return (
                    <Fragment key={c}>
                      {c === 0 ? (
                        <th scope="row" className="px-2.5 py-1.5 text-left font-normal whitespace-nowrap text-muted-foreground">
                          {content}
                        </th>
                      ) : (
                        <td className="px-2.5 py-1.5 font-medium whitespace-nowrap">{content}</td>
                      )}
                    </Fragment>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Device checks ---------------------------------------------------------------

/** Less motion asked for, or a phone on its side, where a full-height story does not fit. */
const STILL = "(prefers-reduced-motion: reduce), (orientation: landscape) and (max-height: 500px)";
const WIDE = "(min-width: 1024px)";

function watch(query: string, notify: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
const watchMotion = (notify: () => void) => watch(STILL, notify);
const watchWidth = (notify: () => void) => watch(WIDE, notify);
const isWide = () => window.matchMedia(WIDE).matches;

type DeviceHints = Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
let device: boolean | undefined;

/** Enough memory, a fair connection and real graphics hardware. Checked once. */
function capableDevice() {
  const nav = navigator as DeviceHints;
  // "3g" is not excluded: browsers report it for any long delay, even on fast 4G.
  if (nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? "")) return false;
  if ((nav.deviceMemory ?? 4) <= 2 || (nav.hardwareConcurrency ?? 4) <= 2) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

function canRun3d() {
  device ??= capableDevice();
  return device && !window.matchMedia(STILL).matches;
}
