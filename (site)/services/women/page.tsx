import type { Metadata } from "next";
import { ServicesPage } from "@/components/ServicesPage";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Women’s Services" };
export const dynamic = "force-dynamic";

export default async function Women() {
  return (
    <ServicesPage
      audience="women"
      intro="Hair, colour, treatments, skincare and beauty services from the Bellissimo team."
      categories={await getCatalog("women")}
      notice={<><strong>Women&rsquo;s menu coming soon.</strong> The entries below are sample listings that show how the menu will be organised. Prices have not been confirmed, so none are shown. Please call the salon for current women&rsquo;s services and rates.</>}
    />
  );
}
