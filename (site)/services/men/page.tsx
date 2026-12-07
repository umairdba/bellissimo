import type { Metadata } from "next";
import { ServicesPage } from "@/components/ServicesPage";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Men’s Services & Prices" };
export const dynamic = "force-dynamic";

export default async function Men() {
  return (
    <ServicesPage
      audience="men"
      intro="Precision haircuts and fades, classic shaves, beard grooming, colour, facials and massage, delivered by professional and friendly barbers in a hygienic setting."
      categories={await getCatalog("men")}
    />
  );
}
