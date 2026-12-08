import { useCallback, useContext, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ChevronsRight } from "lucide-react";

import { SlideNavContext } from "@/components/GateDoorSlider";

import { cn } from "@/lib/utils";

// Sizes (px) — same proportions as the old gate app's button.
const CAP = 154;
const COVER = 198;
// Far enough to clear the button completely.
const COVER_OPEN_X = COVER + 24;
// How high the round cap stands above its base (its side wall height).
const CAP_LIFT = 15;
// The glass edge band under the lid (matches the lid's 14px drop shadow).
const GLASS_DEPTH = 14;
// How far the glass lid sits above the button's centre. Its bottom face (and
// the outlines that trace it) moves with it, so the 3D stays right.
const GLASS_RAISE = 22;
// Space between the inner and outer outline. Big enough that the outer
// one's top edge clears the raised glass lid (GLASS_RAISE - GLASS_DEPTH + a bit).
const OUTER_GAP = 14;
// How far the glass must be slid (share of its travel) before it stays open.
const OPEN_THRESHOLD = 0.45;
// Closes by itself 15 s after opening if nothing is pressed, and 15 s after a
// press (a second press, e.g. to stop the gate halfway, is common).
const RELOCK_IDLE_MS = 15_000;
const RELOCK_AFTER_PRESS_MS = 15_000;

type Tone = "door" | "gate";

const SIDE_ARROW =
  "absolute top-[151px] z-[5] flex size-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-secondary";

const TONE = {
  door: { cap: "text-primary-foreground", ring: "var(--primary)", text: "text-primary" },
  gate: { cap: "text-gate-foreground", ring: "var(--gate)", text: "text-gate" },
} as const;

interface PressButtonProps {
  tone: Tone;
  // Big word on the button, e.g. "Unlock" or "Press".
  label: string;
  // Small line under it, e.g. "Open · Stop · Close".
  hint: string;
  icon: ReactNode;
  busy: boolean;
  // True for a few seconds after a press went through: the square outlines pulse.
  success: boolean;
  disabled: boolean;
  onPress: () => void;
}

// A round physical-looking button under a glass safety cover, like an
// emergency switch. Slide the glass to the right to uncover it, then press.
// Slide only, no tap. The glass slides back by itself (times above), or slide
// it back by hand. Used for both the Door and the Gate.
export function PressButton({ tone, label, hint, icon, busy, success, disabled, onPress }: PressButtonProps) {
  const [open, setOpen] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [pressed, setPressed] = useState(false);
  const slideNav = useContext(SlideNavContext);
  const relockTimer = useRef<number | null>(null);

  const clearRelock = useCallback(() => {
    if (relockTimer.current !== null) {
      window.clearTimeout(relockTimer.current);
      relockTimer.current = null;
    }
  }, []);

  const armRelock = useCallback(
    (ms: number) => {
      clearRelock();
      relockTimer.current = window.setTimeout(() => {
        relockTimer.current = null;
        setOpen(false);
      }, ms);
    },
    [clearRelock],
  );

  useEffect(() => clearRelock, [clearRelock]);

  // Switching between Gate and Door started: cover the button before it slides away.
  const leaving = slideNav?.leaving ?? 0;
  useEffect(() => {
    if (leaving === 0) return;
    clearRelock();
    setOpen(false);
    setDragging(false);
  }, [leaving, clearRelock]);

  const onCoverPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const base = open ? COVER_OPEN_X : 0;
    setDragX(base);
    setDragging(true);

    // Stop the phone from scrolling the page while the finger slides the glass.
    const blockScroll = (ev: TouchEvent) => ev.preventDefault();
    document.addEventListener("touchmove", blockScroll, { passive: false, capture: true });

    const clamp = (clientX: number) => Math.max(0, Math.min(COVER_OPEN_X, base + (clientX - startX)));
    const move = (ev: PointerEvent) => {
      ev.preventDefault();
      setDragX(clamp(ev.clientX));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      document.removeEventListener("touchmove", blockScroll, true);
      const nowOpen = clamp(ev.clientX) > COVER_OPEN_X * OPEN_THRESHOLD;
      setDragging(false);
      setOpen(nowOpen);
      if (nowOpen) armRelock(RELOCK_IDLE_MS);
      else clearRelock();
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };

  const handlePress = () => {
    if (!open || busy || disabled) return;
    armRelock(RELOCK_AFTER_PRESS_MS);
    onPress();
  };

  const offset = dragging ? dragX : open ? COVER_OPEN_X : 0;
  const housing = `color-mix(in oklab, ${TONE[tone].ring} 40%, #000)`;
  // The cap's side wall: the cap's circle repeated every 1px down to the base,
  // all in one colour, so top and bottom join into one solid cylinder.
  // Each step a little darker going down, like light falling on a real
  // cylinder; then a dark line where it meets the base, then its shadow.
  const ring = TONE[tone].ring;
  const sideWall = [
    ...Array.from({ length: CAP_LIFT }, (_, i) => {
      const share = Math.round(68 - (i / (CAP_LIFT - 1)) * 30);
      return `0 ${i + 1}px 0 color-mix(in oklab, ${ring} ${share}%, #000)`;
    }),
    `0 ${CAP_LIFT + 1}px 0 rgba(0,0,0,.55)`,
    `0 ${CAP_LIFT + 10}px 18px rgba(0,0,0,.45)`,
  ].join(", ");
  // The top face: a light rim at the edge, light on the upper half, shade on the lower.
  const topFace =
    "inset 0 0 0 1.5px rgba(255,255,255,.22), inset 0 5px 8px rgba(255,255,255,.35), inset 0 -10px 18px rgba(0,0,0,.28)";

  return (
    <div className="relative flex w-full flex-col items-center gap-2 py-10">
      {/* ‹ › on both sides: either one brings the other button in (endless loop) */}
      {slideNav && (
        <>
          <button type="button" aria-label="Show the other button" onClick={slideNav.fromLeft} className={cn(SIDE_ARROW, "left-0")}>
            <ChevronLeft className="size-5" strokeWidth={2} />
          </button>
          <button type="button" aria-label="Show the other button" onClick={slideNav.fromRight} className={cn(SIDE_ARROW, "right-0")}>
            <ChevronRight className="size-5" strokeWidth={2} />
          </button>
        </>
      )}
      <div className="relative flex h-[222px] w-full max-w-[314px] items-center justify-center">
        {/* Floor inside the inner square: solid button colour (the cap is the lighter shade) */}
        <span
          className="pointer-events-none absolute"
          style={{
            width: COVER,
            height: COVER,
            left: "50%",
            top: "50%",
            marginLeft: -COVER / 2,
            marginTop: -COVER / 2 - GLASS_RAISE + GLASS_DEPTH,
            borderRadius: 14,
            background: TONE[tone].ring,
          }}
        />
        {/* Outline of where the glass stands: its BOTTOM face, i.e. the lid's
            shape dropped by the glass's 14px thickness (shows once the glass is slid away) */}
        <Outline size={COVER} radius={14} glow={success} glowClass={TONE[tone].text} hidden={!open && !dragging} />
        {/* a second, larger square around it */}
        <Outline size={COVER + OUTER_GAP * 2} radius={10} glow={success} glowClass={TONE[tone].text} delayed />

        {/* Housing + cap. The part of their shadow that falls below the floor is
            hidden where the glass stands, with a soft edge that slides sideways
            exactly with the glass. (The glass casts its own shadow there.) */}
        <div
          className="absolute inset-y-0 left-1/2 flex items-center justify-center"
          style={(() => {
            const w = COVER + 160; // floor sits 80px in from this box's left side
            const image = `linear-gradient(#000, #000), linear-gradient(to right, #000 ${w + 80 - 16}px, transparent ${w + 80 + 16}px)`;
            const size = `100% calc(50% + ${COVER / 2 - GLASS_RAISE + GLASS_DEPTH}px), ${w * 2}px 100%`;
            const position = `0 0, ${offset - w}px 0`;
            const transition = dragging ? "none" : "mask-position .34s cubic-bezier(.3,.9,.3,1), -webkit-mask-position .34s cubic-bezier(.3,.9,.3,1)";
            return {
              width: w,
              marginLeft: -w / 2,
              maskImage: image,
              WebkitMaskImage: image,
              maskSize: size,
              WebkitMaskSize: size,
              maskPosition: position,
              WebkitMaskPosition: position,
              maskRepeat: "no-repeat",
              WebkitMaskRepeat: "no-repeat",
              transition,
            };
          })()}
        >
        {/* the housing the cap sinks into */}
        <span
          className="absolute rounded-full transition-shadow duration-100"
          style={{
            width: CAP,
            height: CAP,
            background: housing,
            boxShadow: pressed ? "inset 0 10px 20px rgba(0,0,0,.6)" : "0 22px 22px rgba(0,0,0,.35)",
          }}
        />

        {/* the cap */}
        <button
          type="button"
          inert={!open}
          disabled={disabled}
          onClick={handlePress}
          onPointerDown={() => setPressed(true)}
          onPointerUp={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          onPointerCancel={() => setPressed(false)}
          className={cn(
            "relative flex flex-col items-center justify-center gap-1 rounded-full transition-[transform,box-shadow,opacity] duration-100 select-none disabled:cursor-not-allowed disabled:brightness-75 disabled:saturate-[.35]",
            TONE[tone].cap,
          )}
          style={{
            width: CAP,
            height: CAP,
            background: `color-mix(in oklab, ${TONE[tone].ring} 82%, white)`,
            transform: pressed ? "translateY(7px)" : `translateY(-${CAP_LIFT}px)`,
            boxShadow: pressed
              ? "inset 0 8px 16px rgba(0,0,0,.5)"
              : `${topFace}, ${sideWall}`,
          }}
        >
          {icon}
          <span className="text-[22px] leading-none font-black tracking-[-.03em] uppercase">{label}</span>
          <span className="max-w-[120px] text-center font-mono text-[9px] leading-tight tracking-[.1em] uppercase opacity-75">
            {hint}
          </span>
        </button>
        </div>

        {/* Clip box for the glass only, wide enough that it never shows. */}
        <div
          className="pointer-events-none absolute z-10 overflow-hidden"
          style={{ width: 760, height: COVER + 70, left: "50%", top: "50%", marginLeft: -COVER / 2 - 60, marginTop: -(COVER / 2) - GLASS_RAISE }}
        >
          {/* the glass */}
          <div
            role="button"
            tabIndex={0}
            aria-label={open ? "Slide the safety cover back" : "Slide the safety cover to the right to uncover the button"}
            aria-pressed={open}
            onPointerDown={onCoverPointerDown}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              if (open) {
                clearRelock();
                setOpen(false);
              } else {
                setOpen(true);
                armRelock(RELOCK_IDLE_MS);
              }
            }}
            className="pointer-events-auto absolute top-0 left-[60px] cursor-grab touch-none outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
            style={{
              width: COVER,
              height: COVER,
              transform: `translateX(${offset}px)`,
              transition: dragging ? "none" : "transform .34s cubic-bezier(.3,.9,.3,1)",
            }}
          >
            {/* The glass's front edge (the side you actually see): the strip between the
                lid's bottom outline and the same outline one thickness lower. Bright on the
                flat front, darker where it curves round the corners, to show the shape. */}
            {/* Shadow the glass casts on the ground, like the button's: from its bottom
                face, only outside the glass, and it travels with the glass. */}
            <span
              className="pointer-events-none absolute left-0"
              style={{
                top: GLASS_DEPTH,
                width: COVER,
                height: COVER,
                borderRadius: 14,
                boxShadow: "0 10px 18px rgba(0,0,0,.4)",
              }}
            />
            <GlassEdge />
            {/* lid */}
            <span className="absolute inset-0 flex items-end justify-center overflow-hidden rounded-[14px] border border-white/60 bg-white/30 pb-3.5 shadow-[inset_0_-14px_26px_rgba(255,255,255,.18)] backdrop-blur-[7px] backdrop-saturate-125 dark:border-white/20 dark:bg-white/10 dark:shadow-[inset_0_-14px_26px_rgba(0,0,0,.12)]">
              {/* Seen through the top: the far wall of the glass (a faint band along the top),
                  and the glass's bottom edge one thickness lower, blurred because it is
                  seen through the frosted glass. */}
              <span
                className="pointer-events-none absolute inset-x-0 rounded-[13px] border-[1.5px] border-white/70 blur-[2px] dark:border-white/30"
                style={{ top: GLASS_DEPTH, bottom: -GLASS_DEPTH }}
              />
              {/* far wall: everything above the bottom-edge curve, corners included */}
              <GlassFarWall />
              <span className="flex items-center gap-1.5 rounded-full border border-white/30 bg-black/40 px-2.5 py-[5px] font-mono text-[8.5px] tracking-[.16em] whitespace-nowrap text-white/90 uppercase">
                Slide cover
                <ChevronsRight className="size-3.5" />
              </span>
              <span className="absolute top-1/2 right-[9px] h-14 w-[13px] -translate-y-1/2 rounded-md border border-white/80 bg-white/50 dark:border-white/45 dark:bg-white/25" />
            </span>
          </div>
        </div>
      </div>
      <p className="h-4 text-center text-[11px] text-muted-foreground">
        Slide the glass to press
      </p>
    </div>
  );
}

interface OutlineProps {
  size: number;
  radius: number;
  // After a good press: a coloured copy fades in on top and pulses outwards,
  // then fades out slowly when it ends (never just disappears).
  glow: boolean;
  glowClass: string;
  delayed?: boolean;
  // Seen through the frosted glass it looks bent, so it only shows once the glass is slid away.
  hidden?: boolean;
}

// One square outline around the glass's bottom face.
function Outline({ size, radius, glow, glowClass, delayed, hidden }: OutlineProps) {
  const place = {
    width: size,
    height: size,
    left: "50%",
    top: "50%",
    marginLeft: -size / 2,
    marginTop: -size / 2 - GLASS_RAISE + GLASS_DEPTH,
    borderRadius: radius,
  };
  return (
    <span className={cn("transition-opacity duration-300", hidden ? "opacity-0" : "opacity-100")}>
      <span className="pointer-events-none absolute border border-border" style={place} />
      {/* Coloured outline + its growing pulse ring; fades in fast, out slowly */}
      <span
        className={cn(
          "pointer-events-none absolute transition-opacity ease-out",
          glow ? "opacity-100 duration-300" : "opacity-0 duration-1000",
          glowClass,
        )}
        style={place}
      >
        <span className="absolute inset-[-1px] border-[1.5px] border-current" style={{ borderRadius: radius }} />
        <span
          className={cn("animate-press-success absolute inset-[-1px] border-2 border-current", delayed && "[animation-delay:1s]")}
          style={{ borderRadius: radius }}
        />
      </span>
    </span>
  );
}

const EDGE_RADIUS = 14;

// Front edge of the glass, drawn as its exact shape so the corners can be shaded.
function GlassEdge() {
  const shadeId = useId();
  const w = COVER;
  const h = COVER;
  const r = EDGE_RADIUS;
  const d = GLASS_DEPTH;
  const path = [
    `M0 ${h - r}`,
    `L0 ${h - r + d}`,
    `A${r} ${r} 0 0 0 ${r} ${h + d}`,
    `L${w - r} ${h + d}`,
    `A${r} ${r} 0 0 0 ${w} ${h - r + d}`,
    `L${w} ${h - r}`,
    `A${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L${r} ${h}`,
    `A${r} ${r} 0 0 1 0 ${h - r}`,
    "Z",
  ].join(" ");
  const corner = `${((r / w) * 100).toFixed(1)}%`;
  const cornerEnd = `${(100 - (r / w) * 100).toFixed(1)}%`;
  return (
    <svg
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      width={w}
      height={h + d}
      viewBox={`0 0 ${w} ${h + d}`}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${shadeId}-light`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="rgb(228,234,239)" stopOpacity=".95" />
          <stop offset={corner} stopColor="rgb(248,250,252)" stopOpacity=".95" />
          <stop offset={cornerEnd} stopColor="rgb(248,250,252)" stopOpacity=".95" />
          <stop offset="100%" stopColor="rgb(228,234,239)" stopOpacity=".95" />
        </linearGradient>
        <linearGradient id={`${shadeId}-dark`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="rgb(78,98,110)" stopOpacity=".92" />
          <stop offset={corner} stopColor="rgb(158,186,200)" stopOpacity=".85" />
          <stop offset={cornerEnd} stopColor="rgb(158,186,200)" stopOpacity=".85" />
          <stop offset="100%" stopColor="rgb(78,98,110)" stopOpacity=".92" />
        </linearGradient>
      </defs>
      <path d={path} fill={`url(#${shadeId}-light)`} className="dark:hidden" />
      <path d={path} fill={`url(#${shadeId}-dark)`} className="hidden dark:inline" />
    </svg>
  );
}

// The far (back) wall of the glass, seen dimly through the top: the strip between
// the lid's top outline and the same outline one thickness lower. Seen from
// inside, its curved corners catch more light than the flat middle, so they're lighter.
function GlassFarWall() {
  const shadeId = useId();
  const w = COVER - 2; // inside the lid's 1px border
  const r = EDGE_RADIUS - 1;
  const d = GLASS_DEPTH;
  const path = [
    `M0 ${r}`,
    `A${r} ${r} 0 0 1 ${r} 0`,
    `L${w - r} 0`,
    `A${r} ${r} 0 0 1 ${w} ${r}`,
    `L${w} ${r + d}`,
    `A${r} ${r} 0 0 0 ${w - r} ${d}`,
    `L${r} ${d}`,
    `A${r} ${r} 0 0 0 0 ${r + d}`,
    "Z",
  ].join(" ");
  const corner = `${((r / w) * 100).toFixed(1)}%`;
  const cornerEnd = `${(100 - (r / w) * 100).toFixed(1)}%`;
  return (
    <svg
      className="pointer-events-none absolute top-0 left-0"
      width={w}
      height={r + d}
      viewBox={`0 0 ${w} ${r + d}`}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${shadeId}-light`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="rgb(255,255,255)" stopOpacity=".42" />
          <stop offset={corner} stopColor="rgb(255,255,255)" stopOpacity=".28" />
          <stop offset={cornerEnd} stopColor="rgb(255,255,255)" stopOpacity=".28" />
          <stop offset="100%" stopColor="rgb(255,255,255)" stopOpacity=".42" />
        </linearGradient>
        <linearGradient id={`${shadeId}-dark`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="rgb(120,146,160)" stopOpacity=".4" />
          <stop offset={corner} stopColor="rgb(40,52,60)" stopOpacity=".4" />
          <stop offset={cornerEnd} stopColor="rgb(40,52,60)" stopOpacity=".4" />
          <stop offset="100%" stopColor="rgb(120,146,160)" stopOpacity=".4" />
        </linearGradient>
      </defs>
      <path d={path} fill={`url(#${shadeId}-light)`} className="dark:hidden" />
      <path d={path} fill={`url(#${shadeId}-dark)`} className="hidden dark:inline" />
    </svg>
  );
}
