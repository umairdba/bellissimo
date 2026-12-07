/**
 * TEMPORARY: genuine Bellissimo assets served from the existing production media library.
 * Replace with local, optimised copies once the salon supplies the original files.
 * (The staging host bellissimo.247developers.com is intentionally never used.)
 */
const BASE = "https://bellissimo.com.pk/wp-content/uploads";

export const images = {
  logo: `${BASE}/2024/03/cropped-logoo-1.png`,
  banner: `${BASE}/2024/03/top-banner-4-1.jpg`,
  section: [2, 3, 4, 5].map((n) => `${BASE}/2024/03/${n}.jpg`),
  massage: `${BASE}/2024/03/massage.jpg`,
  womenFeature: `${BASE}/2024/04/72472-1024x853.png`,
  gallery: Array.from({ length: 12 }, (_, i) => `${BASE}/2024/03/footer${i + 1}-1.jpg`),
} as const;
