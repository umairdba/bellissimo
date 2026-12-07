import type { Metadata } from "next";
import { Lightbox } from "@/components/Lightbox";
import { images } from "@/lib/images";

export const metadata: Metadata = { title: "Gallery" };

export default function Gallery() {
  return (
    <div className="wrap pt-16 md:pt-24">
      <p className="eyebrow">Gallery</p>
      <h1 className="mt-4 text-4xl md:text-6xl">Life at Bellissimo</h1>
      <div className="mt-12">
        <Lightbox images={images.gallery.map((src, i) => ({ src, alt: `Bellissimo salon photograph ${i + 1}` }))} />
      </div>
    </div>
  );
}
