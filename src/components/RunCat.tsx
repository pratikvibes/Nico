import { useState, useEffect, useRef } from "react";

import idleSprite    from "@/assets/runcat/idle/sprite-0-symbolic.svg";
import activeSprite0 from "@/assets/runcat/active/sprite-0-symbolic.svg";
import activeSprite1 from "@/assets/runcat/active/sprite-1-symbolic.svg";
import activeSprite2 from "@/assets/runcat/active/sprite-2-symbolic.svg";
import activeSprite3 from "@/assets/runcat/active/sprite-3-symbolic.svg";
import activeSprite4 from "@/assets/runcat/active/sprite-4-symbolic.svg";

const ACTIVE_SPRITES = [
  activeSprite0,
  activeSprite1,
  activeSprite2,
  activeSprite3,
  activeSprite4,
] as const;

type CatState = "sleeping" | "walking" | "running";
const ACTIVE_FRAMES = ACTIVE_SPRITES.length;

interface RunCatProps {
  state: CatState;
  size?: number;
  className?: string;
}
export default function RunCat({ state, size = 16, className = "" }: RunCatProps) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (state === "sleeping") { setFrame(0); return; }
    const fps = state === "running" ? 16 : 8;
    const id = setInterval(() => setFrame(f => (f + 1) % ACTIVE_FRAMES), 1000 / fps);
    return () => clearInterval(id);
  }, [state]);

  const src = state === "sleeping" ? idleSprite : ACTIVE_SPRITES[frame];

  return (
    <img src={src} width={size} height={size} alt="" aria-hidden draggable={false}
      className={`inline-block select-none ${className}`}
      style={{ imageRendering: "pixelated" }} />
  );
}

interface JumpingCatProps {
  catState: CatState;
  isInDropdown: boolean;
  navAnchor: React.RefObject<HTMLSpanElement | null>;
  dropAnchor: React.RefObject<HTMLSpanElement | null>;
  navSize?: number;
  dropSize?: number;
}

export function JumpingCat({
  catState,
  isInDropdown,
  navAnchor,
  dropAnchor,
  navSize = 32,
  dropSize = 46,
}: JumpingCatProps) {
  const [frame, setFrame]     = useState(0);
  const [x, setX]             = useState(-300);
  const [y, setY]             = useState(-300);
  const [curSize, setCurSize] = useState(navSize);
  const [squish, setSquish]   = useState(1);
  const [jumping, setJumping] = useState(false);
  const rafRef       = useRef<number>(undefined);
  const initialized  = useRef(false);

  const centre = (el: HTMLSpanElement | null) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  const snap = (inDrop: boolean) => {
    const c = centre(inDrop ? dropAnchor.current : navAnchor.current);
    if (!c) return;
    setX(c.x);
    setY(c.y);
    setCurSize(inDrop ? dropSize : navSize);
  };

  useEffect(() => {
    let r1 = requestAnimationFrame(() => {
      let r2 = requestAnimationFrame(() => {
        snap(false);
        initialized.current = true;
      });
      return () => cancelAnimationFrame(r2);
    });
    return () => cancelAnimationFrame(r1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const resnap = () => {
      if (initialized.current && !jumping) snap(isInDropdown);
    };
    window.addEventListener("resize", resnap);
    window.addEventListener("scroll", resnap, true);
    window.visualViewport?.addEventListener("resize", resnap);
    window.visualViewport?.addEventListener("scroll", resnap);
    (document as any).fonts?.ready?.then(resnap);

    const ro = new ResizeObserver(resnap);
    if (navAnchor.current) ro.observe(navAnchor.current);
    if (dropAnchor.current) ro.observe(dropAnchor.current);
    const headerEl = navAnchor.current?.closest("div.flex.items-center.justify-between");
    if (headerEl) ro.observe(headerEl);

    const t1 = setTimeout(resnap, 100);
    const t2 = setTimeout(resnap, 400);
    const t3 = setTimeout(resnap, 1000);

    return () => {
      window.removeEventListener("resize", resnap);
      window.removeEventListener("scroll", resnap, true);
      window.visualViewport?.removeEventListener("resize", resnap);
      window.visualViewport?.removeEventListener("scroll", resnap);
      ro.disconnect();
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumping, isInDropdown]);

  useEffect(() => {
    if (initialized.current && !jumping) snap(isInDropdown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catState]);

  useEffect(() => {
    if (!initialized.current) return;
    const fromEl = isInDropdown ? navAnchor.current : dropAnchor.current;
    const toEl   = isInDropdown ? dropAnchor.current : navAnchor.current;
    const fromC  = centre(fromEl);
    const toC    = centre(toEl);
    if (!fromC || !toC) { snap(isInDropdown); return; }
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    const fromSize = isInDropdown ? navSize : dropSize;
    const toSize   = isInDropdown ? dropSize : navSize;
    const arcH     = isInDropdown ? 60 : 80;
    const duration = 430;
    const t0       = performance.now();
    setJumping(true);
    const animate = (now: number) => {
      const raw  = Math.min((now - t0) / duration, 1);
      const ease = raw < 0.5 ? 2 * raw * raw : -1 + (4 - 2 * raw) * raw;
      const cx = fromC.x + (toC.x - fromC.x) * ease;
      const cy = fromC.y + (toC.y - fromC.y) * ease - arcH * Math.sin(raw * Math.PI);
      const sz = fromSize + (toSize - fromSize) * ease;
      let sq = 1;
      if (raw > 0.85) {
        const lt = (raw - 0.85) / 0.15;
        sq = lt < 0.5 ? 1 - 0.38 * (lt / 0.5) : 0.62 + 0.38 * ((lt - 0.5) / 0.5);
      }
      setX(cx); setY(cy); setCurSize(sz); setSquish(sq);
      if (raw < 1) {
        rafRef.current = requestAnimationFrame(animate);
      } else {
        const freshC = centre(toEl);
        setJumping(false);
        setSquish(1);
        setCurSize(toSize);
        if (freshC) { setX(freshC.x); setY(freshC.y); }
        else        { setX(toC.x);    setY(toC.y);    }
      }
    };
    rafRef.current = requestAnimationFrame(animate);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInDropdown]);

  useEffect(() => {
    const fps = jumping || catState === "running" ? 14 : catState === "walking" ? 10 : 6;
    const id = setInterval(() => setFrame(f => (f + 1) % ACTIVE_FRAMES), 1000 / fps);
    return () => clearInterval(id);
  }, [jumping, catState]);

  const src = ACTIVE_SPRITES[frame];

  return (
    <img
      src={src}
      alt=""
      aria-hidden
      draggable={false}
      className="fixed pointer-events-none select-none z-[99999]"
      style={{
        width:           curSize,
        height:          curSize,
        left:            x - curSize / 2,
        top:             y - curSize / 2,
        transform:       `scaleY(${squish})`,
        transformOrigin: "bottom center",
        imageRendering:  "pixelated",
      }}
    />
  );
}
