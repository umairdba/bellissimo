import QRCode from "qrcode";
import { requireAdmin } from "@/lib/auth";
import { getSalon } from "@/lib/settings";
import { getSiteUrl } from "@/lib/seo";
import { images } from "@/lib/images";
import { prettyPhone } from "@/lib/format";
import { Hours } from "@/components/Hours";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Booking poster" };
export const dynamic = "force-dynamic";

export default async function Poster() {
  await requireAdmin();
  const [salon, base] = await Promise.all([getSalon(), getSiteUrl()]);
  const url = `${base}/book`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 280, color: { dark: "#1c1917", light: "#ffffff" } });
  const local = /localhost|127\.0\.0\.1/.test(url);
  return (
    <div>
      <div className="print:hidden max-w-2xl">
        <h1 className="text-3xl">Booking poster</h1>
        <p className="mt-2 text-sm text-stone">Print this and put it at the front desk, on the mirror or in the window. Customers point their phone camera at the code and land straight on the booking page.</p>
        {local && <p role="status" className="mt-4 border border-champagne bg-cream p-4 text-sm">This code points to <b>{url}</b>, which only works on this computer. Once the site has its public address, set it as <b>SITE_URL</b> (or in Settings) and the code updates by itself.</p>}
        <div className="mt-4"><PrintButton /></div>
      </div>
      <article aria-label="Poster" className="mx-auto mt-8 w-full max-w-[520px] border-2 border-ink bg-white p-5 sm:p-10 text-center print:mt-0 print:border-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images.logo} alt="Bellissimo" className="mx-auto h-14 w-auto" />
        <p className="eyebrow mt-6">Beauty meets excellence</p>
        <h2 className="mt-3 text-5xl leading-tight">Scan to book</h2>
        <p className="mt-3 text-stone">Pick your service, choose a time, and you&rsquo;re done in a minute.</p>
        <div className="mx-auto mt-6 w-full max-w-[280px] [&_svg]:h-auto [&_svg]:w-full" role="img" aria-label={`QR code for ${url}`} dangerouslySetInnerHTML={{ __html: svg }} />
        <p className="mt-4 break-all text-sm">{url}</p>
        <div className="mt-8 border-t border-champagne pt-6 text-sm">
          <Hours hours={salon.hours} compact />
          <p className="mt-4">{salon.address}</p>
          <p className="mt-1">{prettyPhone(salon.phone)}</p>
        </div>
      </article>
    </div>
  );
}
