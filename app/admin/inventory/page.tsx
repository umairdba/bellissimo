import { requireAdmin } from "@/lib/auth";
import { listProducts } from "@/lib/admin/business";
import { moveStockAction, saveProductAction } from "@/lib/actions/manage";
import { Check, Flash, L, box, field } from "@/components/admin/ui";
import { pkr } from "@/lib/format";

export const metadata = { title: "Inventory" };

export default async function Inventory({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const me = await requireAdmin(); const sp = await searchParams; const owner = me.role === "admin";
  const products = await listProducts(); const low = products.filter((p) => p.is_active && p.stock <= p.reorder_level);
  return (
    <div className="space-y-8">
      <div><h1 className="text-3xl">Inventory</h1><p className="mt-2 text-sm text-stone max-w-2xl">Retail products you sell and supplies you use on the chair. Record stock coming in, sales and usage, and you&rsquo;ll see what is running low.</p></div>
      <Flash error={sp.error} done={sp.done} />
      {low.length > 0 && <p role="status" className="border border-bronze/50 bg-cream p-4 text-sm"><b>Running low:</b> {low.map((p) => `${p.name} (${p.stock} left)`).join(", ")}</p>}
      <form action={moveStockAction} className={`${box} grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end`}>
        <div className="lg:col-span-2"><L htmlFor="mv-p">Product</L><select id="mv-p" name="productId" required className={field}>{products.filter((p) => p.is_active).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock} in stock)</option>)}</select></div>
        <div><L htmlFor="mv-r">What happened</L><select id="mv-r" name="reason" className={field}><option value="purchase">Stock bought</option><option value="sale">Sold to a customer</option><option value="usage">Used in the salon</option><option value="adjustment">Count correction (+/−)</option></select></div>
        <div><L htmlFor="mv-q">Quantity</L><input id="mv-q" name="qty" inputMode="numeric" required className={field} /></div>
        <button className="btn btn-solid">Update stock</button>
        <div className="sm:col-span-2 lg:col-span-5"><Check name="asExpense" label="Also record a purchase as an expense (uses the buying cost)" /></div>
      </form>
      <div className="overflow-x-auto"><table className="w-full text-sm min-w-[640px]">
        <caption className="sr-only">Products</caption>
        <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Product</th><th className="pr-4 font-normal">Type</th><th className="pr-4 font-normal text-right">In stock</th><th className="pr-4 font-normal text-right">Low at</th><th className="pr-4 font-normal text-right">Sells for</th><th className="font-normal text-right">Buys for</th></tr></thead>
        <tbody>{products.map((p) => (
          <tr key={p.id} className={`border-b border-champagne/60 ${p.is_active ? "" : "opacity-50"}`}><td className="py-2 pr-4">{p.name}{p.is_demo && <span className="text-xs text-stone"> · sample</span>}{!p.is_active && <span className="text-xs"> · hidden</span>}</td>
            <td className="pr-4">{p.kind === "retail" ? "For sale" : "Salon use"}</td>
            <td className={`pr-4 text-right ${p.is_active && p.stock <= p.reorder_level ? "font-semibold text-red-900" : ""}`}>{p.stock}{p.is_active && p.stock <= p.reorder_level ? " · low" : ""}</td>
            <td className="pr-4 text-right">{p.reorder_level}</td><td className="pr-4 text-right">{p.kind === "retail" ? pkr(p.price_pkr) : "–"}</td><td className="text-right">{p.cost_pkr ? pkr(p.cost_pkr) : "–"}</td></tr>))}
        </tbody></table></div>
      {owner && (
        <details className={box}><summary className="cursor-pointer text-lg">+ New product</summary>
          <form action={saveProductAction} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <div className="lg:col-span-2"><L htmlFor="np-n">Name</L><input id="np-n" name="name" required className={field} /></div>
            <div><L htmlFor="np-k">Type</L><select id="np-k" name="kind" className={field}><option value="retail">For sale</option><option value="salon_use">Salon use</option></select></div>
            <div><L htmlFor="np-p">Selling price</L><input id="np-p" name="price" inputMode="numeric" defaultValue="0" className={field} /></div>
            <div><L htmlFor="np-c">Buying cost</L><input id="np-c" name="cost" inputMode="numeric" defaultValue="0" className={field} /></div>
            <div><L htmlFor="np-r">Warn me at</L><input id="np-r" name="reorder" inputMode="numeric" defaultValue="3" className={field} /></div>
            <button className="btn btn-solid">Add product</button>
          </form></details>
      )}
    </div>
  );
}
