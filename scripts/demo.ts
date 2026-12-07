// npm run demo:load   -> adds ~90 days of clearly-labelled sample data
// npm run demo:clear  -> removes it again (real data is never touched)
import { clearDemo, demoStatus, loadDemo } from "../lib/admin/demo";

async function main() {
  const cmd = process.argv[2];
  if (cmd === "load") { const r = await loadDemo(); console.log(`Demo data loaded: ${r.customers} customers, ${r.appointments} bookings, ${r.reviews} reviews.`); }
  else if (cmd === "clear") { await clearDemo(); console.log("Demo data removed."); }
  else console.log(await demoStatus());
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
