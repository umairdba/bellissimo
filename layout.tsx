import type { Metadata, Viewport } from "next";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/dm-sans";
import "./globals.css";

import { getSiteUrl } from "@/lib/seo";
import { images } from "@/lib/images";

export const viewport: Viewport = { themeColor: "#1c1917" };

export async function generateMetadata(): Promise<Metadata> {
  const base = await getSiteUrl();
  const description = "Bellissimo Hair Salon in Islamabad (O-9). Professional haircuts, grooming, colour, facials and massage in a hygienic, welcoming salon. Beauty Meets Excellence.";
  return {
    metadataBase: new URL(base),
    title: { default: "Bellissimo Hair Salon · Islamabad", template: "%s · Bellissimo Hair Salon" },
    description,
    alternates: { canonical: "./" },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: "Bellissimo", statusBarStyle: "default" },
    openGraph: { type: "website", siteName: "Bellissimo Hair Salon", locale: "en_PK", title: "Bellissimo Hair Salon · Islamabad", description, images: [{ url: images.banner }] },
    twitter: { card: "summary_large_image", title: "Bellissimo Hair Salon · Islamabad", description, images: [images.banner] },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen flex flex-col" suppressHydrationWarning>{children}</body>
    </html>
  );
}
