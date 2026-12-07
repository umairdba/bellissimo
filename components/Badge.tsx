export function SampleBadge({ children = "Sample listing" }: { children?: React.ReactNode }) {
  return (
    <span className="inline-block border border-bronze/60 text-bronze-dark text-[0.62rem] tracking-[0.16em] uppercase px-2 py-0.5 align-middle">
      {children}
    </span>
  );
}
