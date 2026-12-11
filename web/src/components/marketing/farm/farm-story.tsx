"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FarmScene } from "./scene";

type Step = { title: string; text: string; legend?: readonly { label: string; className: string }[] };

/**
 * Landing page opening: the hero, then four short steps beside a 3D farm that
 * changes as the visitor scrolls. The server sends a version with still
 * pictures; it stays that way for visitors who prefer less motion and on weak
 * devices or slow connections. Elsewhere the 3D code is loaded after the page.
 */
export function FarmStory({ hero, steps, labels }: { hero: React.ReactNode; steps: readonly Step[]; labels: { pause: string; play: string } }) {
  const capable = useSyncExternalStore(watchMotion, canRun3d, () => false);
  const wide = useSyncExternalStore(watchWidth, isWide, () => true);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const opening = useRef<HTMLDivElement>(null);
  const scene = useRef<FarmScene>(null);
  const live = capable && !failed;

  useEffect(() => {
    const sectionEl = section.current;
    const stageEl = stage.current;
    const canvasEl = canvas.current;
    if (!live || !sectionEl || !stageEl || !canvasEl) return;
    let stopped = false;

    const progress = () => {
      // How far the stage has travelled, measured in steps.
      const y = stageEl.getBoundingClientRect().top - sectionEl.getBoundingClientRect().top;
      const tops = [...sectionEl.querySelectorAll<HTMLElement>("[data-step]")].map((el) => el.offsetTop);
      let i = 0;
      while (i < tops.length - 2 && y >= tops[i + 1]) i++;
      return i + Math.min(1, Math.max(0, (y - tops[i]) / (tops[i + 1] - tops[i])));
    };
    const onScroll = () => scene.current?.setProgress(progress());
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "mouse") scene.current?.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    };
    const observer = new IntersectionObserver(([entry]) => scene.current?.setVisible(entry.isIntersecting));

    const load = async () => {
      try {
        const { createFarmScene } = await import("./scene");
        if (stopped) return;
        scene.current = createFarmScene(canvasEl, {
          shift: wide ? "right" : "up",
          openingSpace: () => opening.current?.offsetTop ?? stageEl.clientHeight * 0.6,
          lowPower: !wide,
          onReady: () => setReady(true),
          onLost: () => setFailed(true),
        });
        scene.current.setProgress(progress(), true);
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
    };
  }, [live, wide]);

  const togglePaused = () => {
    scene.current?.setPaused(!paused);
    setPaused(!paused);
  };

  if (!live) {
    return (
      <section className="border-b bg-accent">
        <div className={cn("mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_1.1fr]", SCREEN)}>
          <Still index={0} eager className="lg:order-2" />
          {hero}
        </div>
        <ol className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          {steps.map((step, i) => (
            <li key={step.title} className="overflow-hidden rounded-xl border bg-card">
              <Still index={i + 1} className="bg-accent" />
              <div className="p-5">
                <StepText step={step} />
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section ref={section} className="relative border-b bg-accent">
      <div ref={stage} className="sticky top-16 h-[calc(100svh-4rem)] overflow-hidden">
        {ready ? null : (
          <div className="mx-auto grid h-full max-w-6xl content-start px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:content-center">
            <Still index={0} eager className="lg:col-start-2" />
          </div>
        )}
        <canvas ref={canvas} aria-hidden className={cn("absolute inset-0 size-full transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")} />
      </div>
      <div className="pointer-events-none relative -mt-[calc(100svh-4rem)]">
        {/* On phones the text has its own ground, so it stays readable when it scrolls over the farm */}
        <div data-step className={cn("flex items-end pt-52 lg:items-center lg:pt-0", SCREEN)}>
          <div ref={opening} className="w-full bg-accent pb-8 lg:bg-transparent lg:pb-0">
            <div className="mx-auto max-w-6xl px-4 sm:px-6">
              <div className="pointer-events-auto w-full lg:max-w-sm">{hero}</div>
            </div>
          </div>
        </div>
        {steps.map((step) => (
          <div key={step.title} data-step className={cn("mx-auto flex max-w-6xl items-end px-4 pb-20 sm:px-6 lg:items-center lg:pb-0", SCREEN)}>
            <div className="pointer-events-auto w-full rounded-xl border bg-card p-6 shadow-sm sm:max-w-sm lg:p-8">
              <StepText step={step} large />
            </div>
          </div>
        ))}
      </div>
      {/* Stays in the corner of the stage */}
      <div className="pointer-events-none sticky bottom-0 -mt-16 flex h-16 items-center justify-end px-4 sm:px-6">
        <Button type="button" variant="outline" size="icon" className="pointer-events-auto bg-card" onClick={togglePaused} aria-label={paused ? labels.play : labels.pause} title={paused ? labels.play : labels.pause}>
          {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
        </Button>
      </div>
    </section>
  );
}

/** One step fills the screen below the header. */
const SCREEN = "min-h-[calc(100svh-4rem)]";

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

function StepText({ step, large = false }: { step: Step; large?: boolean }) {
  return (
    <>
      <h2 className={cn("font-semibold tracking-tight text-primary text-balance", large ? "text-2xl lg:text-3xl" : "text-base")}>{step.title}</h2>
      <p className={cn("mt-2 leading-relaxed text-muted-foreground text-pretty", large ? "text-base" : "text-sm")}>{step.text}</p>
      {step.legend ? (
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
          {step.legend.map((l) => (
            <li key={l.label} className="flex items-center gap-2 text-sm">
              <span className={cn("size-3 rounded-sm", l.className)} aria-hidden />
              {l.label}
            </li>
          ))}
        </ul>
      ) : null}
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
