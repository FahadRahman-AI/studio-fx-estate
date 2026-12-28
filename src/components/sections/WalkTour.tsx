"use client";

import { useRef, useState } from "react";
import { walkTour } from "@/lib/content";
import { Section } from "@/components/ui/Section";
import { buttonPrimary, buttonSecondary } from "@/components/ui/button";

/**
 * Walkable house. The 3D page (public/walkthrough) is about 20 MB, so it only loads when
 * the visitor asks for it. Phones open it as its own page, where it has the whole screen.
 */
export function WalkTour() {
  const [live, setLive] = useState(false);
  const [copied, setCopied] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  const start = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const small = window.matchMedia("(max-width: 47.99rem), (pointer: coarse)").matches;
    if (small || e.metaKey || e.ctrlKey || e.shiftKey) return; // follow the link instead
    e.preventDefault();
    setLive(true);
    frame.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(new URL(walkTour.href, window.location.origin).href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      window.open(walkTour.href, "_blank", "noopener");
    }
  };

  return (
    <Section id="walk" index={0} label="Try it" title={walkTour.title}>
      <div className="page-grid gap-y-8">
        <div ref={frame} className="relative col-span-12 aspect-[4/5] overflow-hidden bg-black sm:aspect-video md:max-h-[86svh] md:w-full">
          {live ? (
            <iframe
              src={`${walkTour.href}?embed=1`}
              title="Walkable 3D house"
              allow="fullscreen; gamepad; clipboard-write"
              data-lenis-prevent
              className="absolute inset-0 h-full w-full border-0"
            />
          ) : (
            <a href={walkTour.href} onClick={start} className="group absolute inset-0 block text-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={walkTour.poster} alt={walkTour.posterAlt} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
              <span className="press type-ui absolute bottom-4 left-4 bg-white px-5 py-4 text-black group-hover:bg-black group-hover:text-white md:bottom-6 md:left-6">
                Walk through the house +
              </span>
            </a>
          )}
        </div>
        <p className="type-body col-span-12 max-w-[56ch] text-grey md:col-span-6">{walkTour.body}</p>
        <div className="col-span-12 flex flex-wrap content-start gap-2 md:col-span-6 md:justify-end">
          <a href={walkTour.href} target="_blank" rel="noopener" className={`${buttonPrimary} px-5 py-4`}>
            Open full screen
          </a>
          <button type="button" onClick={copy} className={`${buttonSecondary} px-5 py-4`}>
            {copied ? "Link copied" : "Copy the link"}
          </button>
        </div>
        <p className="type-meta col-span-12 text-grey">{walkTour.note}</p>
      </div>
    </Section>
  );
}
