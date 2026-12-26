import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** The chuyến's slide to a station, once per press (art §7: motion answers a press). */
const RIDE = { duration: 250, easing: "cubic-bezier(0.05, 0.7, 0.1, 1)" } as const;

/**
 * The chuyến's ref: it slides to `to`, an "x y" of the drawing, when the station it is `at`
 * changes. With reduced motion it is simply there.
 */
export function useRide(at: string, to: string) {
  const chuyen = useRef<SVGGElement>(null);
  const rode = useRef<readonly [string, string] | null>(null);
  useLayoutEffect(() => {
    const from = rode.current;
    rode.current = [at, to];
    const el = chuyen.current;
    if (!from || from[0] === at || from[1] === to || !el) return;
    if (typeof el.animate !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const px = (place: string) => ({ transform: `translate(${place.replace(" ", "px, ")}px)` });
    el.animate([px(from[1]), px(to)], RIDE);
  }, [at, to]);
  return chuyen;
}

/**
 * The frame round the machine, which scrolls on a narrow screen: its ref, and whether it scrolls
 * now. `beat` and `holes` are places on the machine, as shares of its width.
 */
export function useFrame({
  level,
  zoom,
  beat,
  holes,
}: {
  level: string;
  zoom: number;
  /** The beat's toy, brought to the middle of the frame. */
  beat: number | null;
  /** From the first empty socket to the last. */
  holes: readonly [number, number] | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frame.current;
    if (!el || beat === null || el.scrollWidth <= el.clientWidth) return;
    // A jump, not a glide: the slip already shows the move, and a jump needs no reduced-motion
    // branch.
    el.scrollLeft = beat * el.scrollWidth - el.clientWidth / 2;
  }, [beat, zoom]);

  // Plan v0.7 3.3: on a narrow screen the frame opens on the empty sockets, where the lesson is:
  // all of them if they fit, else the first. Where they are when the level opens, not after
  // each edit -- a frame that jumps while the player works on it loses their place.
  useEffect(() => {
    const el = frame.current;
    if (!el || holes === null || el.scrollWidth <= el.clientWidth) return;
    const [from, to] = [holes[0] * el.scrollWidth, holes[1] * el.scrollWidth];
    el.scrollLeft = to - from <= el.clientWidth ? (from + to - el.clientWidth) / 2 : from;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per level: following the sockets as they fill would move the frame under the player's hand
  }, [level]);

  // Whether the frame scrolls, said under it: on a phone part of the machine is off to the side.
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth + 1));
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => watch.disconnect();
  }, []);
  return [frame, scrolls] as const;
}
