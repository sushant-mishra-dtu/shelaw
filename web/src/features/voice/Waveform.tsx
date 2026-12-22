"use client";

import { useEffect, useRef } from "react";

const BARS = 40;

/** Shows that the microphone hears something. Still on low data, when paused and for people who ask for less motion. */
export function Waveform({ analyser, still }: { analyser: AnalyserNode; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const scale = window.devicePixelRatio || 1;
    el.width = el.clientWidth * scale;
    el.height = el.clientHeight * scale;
    const levels: number[] = Array.from({ length: BARS }, () => 0);
    const samples = new Uint8Array(analyser.fftSize);
    const draw = () => {
      g.clearRect(0, 0, el.width, el.height);
      g.fillStyle = "#115e59";
      const step = el.width / BARS;
      levels.forEach((level, i) => {
        const h = Math.max(4 * scale, level * el.height);
        g.fillRect(i * step + step * 0.2, (el.height - h) / 2, step * 0.6, h);
      });
    };
    draw();
    if (still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      const peak = samples.reduce((m, s) => Math.max(m, Math.abs(s - 128)), 0) / 128;
      levels.push(Math.min(1, peak * 1.6));
      levels.shift();
      draw();
    }, 90);
    return () => clearInterval(timer);
  }, [analyser, still]);
  return <canvas ref={canvas} aria-hidden="true" className="h-20 w-full" />;
}
