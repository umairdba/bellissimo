export type Audience = "men" | "women" | "unisex";

export interface Service {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  pricePkr: number | null;
  durationMin: number;
  durationIsPlaceholder: boolean;
  isPlaceholder: boolean;
  priceVerified: boolean;
  onlineBookable: boolean;
}

export interface ServiceCategory {
  id: number;
  slug: string;
  name: string;
  audience: Audience;
  services: Service[];
}
