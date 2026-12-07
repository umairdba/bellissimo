export function SectionHeading({ eyebrow, title, children, align = "left", as: Tag = "h2" }: {
  eyebrow?: string; title: string; children?: React.ReactNode; align?: "left" | "center"; as?: "h1" | "h2";
}) {
  return (
    <div className={align === "center" ? "text-center mx-auto max-w-2xl" : "max-w-2xl"}>
      {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
      <Tag className="text-3xl md:text-4xl leading-tight">{title}</Tag>
      {children && <p className="mt-4 text-stone leading-relaxed">{children}</p>}
    </div>
  );
}
