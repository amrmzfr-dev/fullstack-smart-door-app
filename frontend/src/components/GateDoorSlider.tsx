import { createContext, useCallback, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

interface GateDoorSliderProps {
  // The gate part; null for people without gate access (then only the door shows).
  gate: ReactNode | null;
  // The door part.
  children: ReactNode;
}

const SLIDE_KEYS = ["gate", "door"] as const;

// Share of the width a swipe must travel before it switches.
const SWITCH_THRESHOLD = 0.22;
const ANIMATION_MS = 320;

// ‹ brings the other one in from the left, › from the right.
// null outside the slider (people without gate access): no arrows.
// leaving: goes up by one each time a switch starts (swipe or arrow), so the
// buttons can close their glass covers before they slide away.
export const SlideNavContext = createContext<{ fromLeft: () => void; fromRight: () => void; leaving: number } | null>(null);

// Gate and Door as an endless two-card loop: swipe either way (or press ‹ or
// ›) and the other one slides in from that side. Gate shows first, because
// you reach the gate before the door. Swiping on a button's glass cover
// slides the cover, not the page.
export function GateDoorSlider({ gate, children }: GateDoorSliderProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  // Offset of the showing card, in px. Negative = moving left.
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  // Which side the other card comes from: 1 = right, -1 = left.
  const [side, setSide] = useState<-1 | 1>(1);
  const drag = useRef<{ x: number; y: number; horizontal: boolean | null; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [leaving, setLeaving] = useState(0);

  const width = () => boxRef.current?.clientWidth ?? 360;

  // dir 1: the other card comes in from the right (the showing one leaves to the left).
  const switchTo = useCallback((dir: -1 | 1) => {
    const w = boxRef.current?.clientWidth ?? 360;
    setLeaving((n) => n + 1);
    setSide(dir);
    setAnimating(true);
    setOffset(-dir * w);
    window.setTimeout(() => {
      setAnimating(false);
      setOffset(0);
      setActive((a) => 1 - a);
    }, ANIMATION_MS);
  }, []);

  const settleBack = () => {
    setAnimating(true);
    setOffset(0);
    window.setTimeout(() => setAnimating(false), ANIMATION_MS);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (animating) return;
    drag.current = { x: event.clientX, y: event.clientY, horizontal: null, moved: false };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d === null) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (d.horizontal === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.horizontal = Math.abs(dx) > Math.abs(dy);
      if (d.horizontal) {
        event.currentTarget.setPointerCapture(event.pointerId);
        setLeaving((n) => n + 1);
      }
    }
    if (!d.horizontal) return;
    d.moved = true;
    setSide(dx < 0 ? 1 : -1);
    setOffset(dx);
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d === null || !d.moved) return;
    suppressClick.current = true;
    if (Math.abs(offset) > width() * SWITCH_THRESHOLD) switchTo(offset < 0 ? 1 : -1);
    else settleBack();
  };

  if (gate === null) {
    return <>{children}</>;
  }

  const slides = [gate, children];
  const w = boxRef.current?.clientWidth ?? 0;
  const moving = offset !== 0;
  const transition = animating ? `transform ${ANIMATION_MS}ms cubic-bezier(.3,.9,.3,1)` : "none";

  return (
    <SlideNavContext.Provider value={{ fromLeft: () => switchTo(-1), fromRight: () => switchTo(1), leaving }}>
      <div className="flex flex-col">
        {/* Both cards share one spot; the other waits just off-screen on the side it will come from. */}
        <div
          ref={boxRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onClickCapture={(event) => {
            if (suppressClick.current) {
              suppressClick.current = false;
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          className="-mx-[18px] grid grid-cols-[minmax(0,1fr)] touch-pan-y items-start overflow-hidden lg:mx-0"
        >
          {slides.map((content, index) => {
            const showing = index === active;
            const x = showing ? offset : offset + side * w;
            return (
              <div
                key={SLIDE_KEYS[index]}
                inert={!showing}
                aria-hidden={!showing}
                className={cn("min-w-0 px-[18px] [grid-area:1/1] lg:px-0", !showing && !moving && !animating && "invisible")}
                style={{ transform: `translateX(${x}px)`, transition }}
              >
                {content}
              </div>
            );
          })}
        </div>
      </div>
    </SlideNavContext.Provider>
  );
}
