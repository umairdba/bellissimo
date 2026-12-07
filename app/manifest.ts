import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Bellissimo Hair Salon",
    short_name: "Bellissimo",
    description: "Book your visit at Bellissimo Hair Salon, Islamabad.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3ece0",
    theme_color: "#1c1917",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Book now", url: "/book" }, { name: "Admin", url: "/admin" }],
  };
}
