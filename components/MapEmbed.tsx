export function MapEmbed({ address }: { address: string }) {
  const q = encodeURIComponent(address);
  return (
    <iframe
      title="Bellissimo Hair Salon on Google Maps"
      src={`https://maps.google.com/maps?q=${q}&t=m&z=15&output=embed&iwloc=near`}
      className="w-full h-full min-h-[18rem] border-0"
      loading="lazy" referrerPolicy="no-referrer-when-downgrade"
    />
  );
}
