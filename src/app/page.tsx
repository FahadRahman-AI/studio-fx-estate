import { Nav } from "@/components/sections/Nav";
import { ScrollHero } from "@/components/sections/ScrollHero";
import { Hero } from "@/components/sections/Hero";
import { Intro } from "@/components/sections/Intro";
import { Services } from "@/components/sections/Services";
import { VideoArchiveGrid } from "@/components/sections/VideoArchiveGrid";
import { BeforeAfterSection } from "@/components/sections/BeforeAfterSection";
import { Process } from "@/components/sections/Process";
import { Pricing } from "@/components/sections/Pricing";
import { Book } from "@/components/sections/Book";
import { Footer } from "@/components/sections/Footer";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <ScrollHero />
        <Intro />
        <Services />
        <VideoArchiveGrid />
        <Hero />
        <BeforeAfterSection />
        <Process />
        <Pricing />
        <Book />
      </main>
      <Footer />
    </>
  );
}
