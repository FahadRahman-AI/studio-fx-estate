import { Nav } from "@/components/sections/Nav";
import { Hero } from "@/components/sections/Hero";
import { WalkTour } from "@/components/sections/WalkTour";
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
        <Hero />
        <WalkTour />
        <Intro />
        <Services />
        <VideoArchiveGrid />
        <BeforeAfterSection />
        <Process />
        <Pricing />
        <Book />
      </main>
      <Footer />
    </>
  );
}
