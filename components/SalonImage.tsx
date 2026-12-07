/* eslint-disable @next/next/no-img-element */
/** Thin wrapper so every photo is lazy-loaded with reserved space. Swap internals for next/image once assets are local. */
export function SalonImage({
  src, alt, className = "", priority = false, ratio,
}: { src: string; alt: string; className?: string; priority?: boolean; ratio?: string }) {
  return (
    <div className={`bg-champagne/50 overflow-hidden ${className}`} style={ratio ? { aspectRatio: ratio } : undefined}>
      <img
        src={src} alt={alt}
        loading={priority ? "eager" : "lazy"} decoding="async"
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
      />
    </div>
  );
}
