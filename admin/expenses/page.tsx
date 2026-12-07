import { requireAdmin } from "@/lib/auth";
import { EXPENSE_CATEGORIES, listExpenses } from "@/lib/admin/business";
import { rangeOf } from "@/lib/admin/reports";
import { addExpenseAction, deleteExpenseAction } from "@/lib/actions/manage";
import { Flash, L, box, field } from "@/components/admin/ui";
import { localDate } from "@/lib/time";
import { pkr } from "@/lib/format";

export const metadata = { title: "Expenses" };

export default async function Expenses({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams; const { from, to } = rangeOf(sp.from, sp.to);
  const rows = await listExpenses(from, to); const total = rows.reduce((n, r) => n + r.amount_pkr, 0);
  const byCat = Object.entries(rows.reduce<Record<string, number>>((m, r) => ((m[r.category] = (m[r.category] ?? 0) + r.amount_pkr), m), {})).sort((a, b) => b[1] - a[1]);
  return (
    <div className="space-y-8">
      <div><h1 className="text-3xl">Expenses</h1><p className="mt-2 text-sm text-stone max-w-2xl">Rent, salaries, bills, stock and anything else you spend. Profit on the Insights page is worked out from these and your takings.</p></div>
      <Flash error={sp.error} done={sp.done} />
      <form action={addExpenseAction} className={`${box} grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end`}>
        <div><L htmlFor="ex-d">Date</L><input id="ex-d" type="date" name="date" defaultValue={localDate(new Date())} required className={field} /></div>
        <div><L htmlFor="ex-c">Category</L><select id="ex-c" name="category" className={field}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></div>
        <div><L htmlFor="ex-a">Amount (Rs.)</L><input id="ex-a" name="amount" inputMode="numeric" required className={field} /></div>
        <div><L htmlFor="ex-n">Note</L><input id="ex-n" name="description" maxLength={200} className={field} /></div>
        <button className="btn btn-solid">Add expense</button>
      </form>
      <form method="get" className="flex flex-wrap items-end gap-4">
        <div><L htmlFor="exf">From</L><input id="exf" type="date" name="from" defaultValue={from} className={field} /></div>
        <div><L htmlFor="ext">To</L><input id="ext" type="date" name="to" defaultValue={to} className={field} /></div>
        <button className="btn btn-line">Show</button>
      </form>
      <p className="text-lg">Total in this period: <b>{pkr(total)}</b> <span className="text-sm text-stone">({rows.length} entries{rows.length === 300 ? ", showing the latest 300" : ""})</span></p>
      {byCat.length > 0 && <ul className="flex flex-wrap gap-3 text-sm">{byCat.map(([c, n]) => <li key={c} className="border border-champagne px-3 py-1.5">{c[0].toUpperCase() + c.slice(1)}: <b>{pkr(n)}</b></li>)}</ul>}
      <div className="overflow-x-auto"><table className="w-full text-sm min-w-[560px]">
        <caption className="sr-only">Expenses</caption>
        <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Date</th><th className="pr-4 font-normal">Category</th><th className="pr-4 font-normal">Note</th><th className="pr-4 font-normal text-right">Amount</th><th className="relative font-normal"><span className="sr-only">Remove</span></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id} className="border-b border-champagne/60"><td className="py-2 pr-4 whitespace-nowrap">{r.spent_on}</td><td className="pr-4 capitalize">{r.category}</td><td className="pr-4">{r.description}{r.is_demo && <span className="text-xs text-stone"> · sample</span>}</td><td className="pr-4 text-right whitespace-nowrap">{pkr(r.amount_pkr)}</td>
            <td><form action={deleteExpenseAction}><input type="hidden" name="id" value={r.id} /><button className="text-xs underline underline-offset-4 py-2" aria-label={`Remove expense ${r.description || r.category} on ${r.spent_on}`}>Remove</button></form></td></tr>))}
        </tbody></table>{rows.length === 0 && <p className="py-6 text-stone text-sm">No expenses in this period.</p>}</div>
    </div>
  );
}
