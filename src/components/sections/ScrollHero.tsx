"use client";

import { useEffect, useRef } from "react";
import { Montserrat } from "next/font/google";

const montserrat = Montserrat({ weight: "100", subsets: ["latin"], display: "swap" });

export function ScrollHero() {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const video = videoRef.current;
    if (!container || !video) return;

    let rafId: number;
    let targetTime = 0;
    let currentTime = 0;

    const onScroll = () => {
      const rect = container.getBoundingClientRect();
      const scrolled = -rect.top;
      const max = container.offsetHeight - window.innerHeight;
      const progress = Math.max(0, Math.min(1, scrolled / max));
      targetTime = progress * (video.duration || 0);
    };

    // Smooth lerp so scrubbing doesn't jank
    const tick = () => {
      currentTime += (targetTime - currentTime) * 0.12;
      if (video.duration && Math.abs(video.currentTime - currentTime) > 0.01) {
        video.currentTime = currentTime;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    // 300vh gives 2× viewport of scroll room to scrub the full video
    <div ref={containerRef} style={{ height: "300vh" }}>
      <section
        className="sticky top-0 h-svh overflow-hidden bg-black"
        aria-label="Upcoming project"
      >
        {/* Video layer */}
        <video
          ref={videoRef}
          src="/videos/fpv-drone-hero.mp4"
          preload="auto"
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
        />

        {/* Dark scrim so text reads against any frame */}
        <div className="absolute inset-0 bg-black/40" />

        {/* Text overlay */}
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <p
            className={`${montserrat.className} text-white/60 type-meta mb-6 tracking-[0.3em]`}
          >
            Coming soon
          </p>
          <h1
            className={`${montserrat.className} text-white`}
            style={{
              fontSize: "clamp(2.5rem, 10vw, 9rem)",
              fontWeight: 100,
              lineHeight: 1,
              letterSpacing: "-0.02em",
              textTransform: "uppercase",
            }}
          >
            Project
            <br />
            coming soon
          </h1>
          <p
            className={`${montserrat.className} mt-8 text-white/50`}
            style={{ fontSize: "0.75rem", fontWeight: 100, letterSpacing: "0.25em", textTransform: "uppercase" }}
          >
            Scroll to preview
          </p>
        </div>

        {/* Scroll progress indicator — hairline at bottom */}
        <ScrollProgress containerRef={containerRef} />
      </section>
    </div>
  );
}

function ScrollProgress({
  containerRef,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const bar = barRef.current;
    if (!container || !bar) return;

    const onScroll = () => {
      const rect = container.getBoundingClientRect();
      const scrolled = -rect.top;
      const max = container.offsetHeight - window.innerHeight;
      const pct = Math.max(0, Math.min(100, (scrolled / max) * 100));
      bar.style.transform = `scaleX(${pct / 100})`;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [containerRef]);

  return (
    <div className="absolute bottom-0 left-0 right-0 h-px bg-white/20">
      <div
        ref={barRef}
        className="h-full bg-white origin-left"
        style={{ transform: "scaleX(0)", transition: "transform 0.05s linear" }}
      />
    </div>
  );
}
