"use client";

import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { useReducedMotion } from "@/lib/hooks";
import { LumiRig, type Mood } from "./rig";

const FIN = "M-5-9C10-15 34-6 43 14 48 26 41 32 31 28 16 24-1 18-8 7Z";

export interface LumiHandle {
  poke: () => void;
}

/** Lumba-lumba ZWallet. Hiasan: maknanya selalu ada juga di teks atau label tombol. */
export function Lumi({ mood, size, fins = false, rise = false, className, ref }: { mood: Mood; size: number; fins?: boolean; rise?: boolean; className?: string; ref?: Ref<LumiHandle> }) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const rig = useRef<LumiRig | null>(null);
  const still = useReducedMotion();
  const first = useRef(mood);

  useLayoutEffect(() => {
    if (!svg.current) return;
    const r = new LumiRig(svg.current, { mood: first.current, rise, still });
    rig.current = r;
    return () => {
      r.destroy();
      rig.current = null;
    };
  }, [rise, still, fins]);
  useEffect(() => {
    first.current = mood;
    rig.current?.setMood(mood);
  }, [mood]);
  useImperativeHandle(ref, () => ({ poke: () => rig.current?.poke() }), []);

  const url = (k: string) => `url(#${id}${k})`;
  return (
    <svg ref={svg} viewBox="0 0 210 220" width={size} height={(size * 220) / 210} aria-hidden className={className} style={{ display: "block", overflow: "visible", pointerEvents: "none" }}>
      <defs>
        <radialGradient id={`${id}a`} gradientUnits="userSpaceOnUse" cx="78" cy="58" r="165">
          <stop stopColor="#8ed0fd" />
          <stop offset=".5" stopColor="#4a9cec" />
          <stop offset="1" stopColor="#2a6cc0" />
        </radialGradient>
        <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1="0" y1="120" x2="0" y2="215">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#d6eafc" />
        </linearGradient>
        <linearGradient id={`${id}f`} x2=".4" y2="1">
          <stop stopColor="#4a9cec" />
          <stop offset="1" stopColor="#2a6cc0" />
        </linearGradient>
        <linearGradient id={`${id}k`} x2="0" y2="1">
          <stop stopColor="#8ed0fd" />
          <stop offset="1" stopColor="#4a9cec" />
        </linearGradient>
      </defs>
      <path data-p="dorsal" d="M-17 14C-16-6-4-24 14-30 10-16 14-2 20 12Z" fill="#2f74c8" />
      {fins ? <path data-p="tail" fill={url("f")} /> : null}
      <path data-p="body" fill={url("a")} />
      <path data-p="belly" fill={url("b")} />
      <path data-p="shine" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="8" strokeLinecap="round" />
      <g data-p="head">
        <ellipse data-p="c1" rx="10" ry="6.5" fill="#ff8fa5" opacity=".6" />
        <ellipse data-p="c2" rx="10" ry="6.5" fill="#ff8fa5" opacity=".6" />
        <path data-p="jaw" fill="#fff" />
        <path data-p="mouth" fill="#7d2942" />
        <path data-p="tongue" fill="#ff8fa5" />
        <path data-p="lip" fill="none" stroke="#1b4f8c" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <path data-p="beak" fill={url("k")} stroke="#2a6cc0" strokeOpacity=".38" strokeWidth="2.2" />
        <path data-p="gloss" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="4.5" strokeLinecap="round" />
        {["1", "2"].map((k) => (
          <g key={k} data-p={`e${k}`}>
            <path data-p={`eye${k}`} fill="#10243a" stroke="#10243a" strokeWidth="3.5" strokeLinejoin="round" />
            <g data-p={`g${k}`} fill="#fff">
              <circle cx="3.8" cy="-6" r="4.6" />
              <circle cx="-3.4" cy="5.5" r="2.2" opacity=".85" />
            </g>
          </g>
        ))}
      </g>
      {fins ? (
        <>
          <path data-p="finL" d={FIN} fill={url("f")} />
          <path data-p="finR" d={FIN} fill={url("f")} />
        </>
      ) : null}
    </svg>
  );
}

/** Mahkota air di kaki Lumi, menutupi tempat badannya terpotong. */
export function Splash({ width }: { width: number }) {
  return (
    <svg viewBox="0 0 200 60" width={width} height={width * 0.3} aria-hidden className="lm-splash">
      <path className="lm-crest" d="M8 34C4 22 14 14 20 24c4-14 18-16 22-2 8-12 22-10 26 2 8-14 24-14 30 0 8-13 24-12 30 0 6-12 20-13 26-1 6-11 20-10 24 3 8-9 16-2 14 8-6 18-46 26-92 26S14 52 8 34Z" fill="#8cc6f8" />
      <path d="M14 40c10-9 20-6 28 0 9-8 20-7 28 0 9-8 22-8 30 0 9-8 21-7 29 0 9-7 20-7 28 0 8-6 18-8 29 0-8 14-44 20-86 20S22 54 14 40Z" fill="#3b83d6" />
      <path d="M30 45c10-5 18-3 26 1M112 46c10-5 18-3 26 1" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
