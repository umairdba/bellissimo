import { requireAdmin } from "@/lib/auth";
import { listLogins } from "@/lib/admin/users";
import { changePasswordAction, createLoginAction, toggleLoginAction } from "@/lib/actions/manage";
import { fmtDate, fmtTime } from "@/lib/time";
import { Flash, L, box, field } from "@/components/admin/ui";

export const metadata = { title: "Account" };

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const logins = me.role === "admin" ? await listLogins() : [];
  return (
    <div className="space-y-14">
      <div><h1 className="text-3xl">Your account</h1><p className="mt-2 text-sm text-stone">Signed in as {me.email} ({me.role === "admin" ? "owner / admin" : me.role === "viewer" ? "read-only" : "manager"})</p><div className="mt-6"><Flash error={sp.error} done={sp.done} /></div></div>

      <section aria-labelledby="pw"><h2 id="pw" className="text-2xl">Change password</h2>
        <form action={changePasswordAction} className={`${box} mt-4 grid gap-5 max-w-md`}>
          <div><L htmlFor="pw-c">Current password</L><input id="pw-c" name="current" type="password" autoComplete="current-password" required className={field} /></div>
          <div><L htmlFor="pw-n">New password (at least 10 characters)</L><input id="pw-n" name="next" type="password" autoComplete="new-password" required minLength={10} className={field} /></div>
          <div><L htmlFor="pw-r">Repeat new password</L><input id="pw-r" name="confirm" type="password" autoComplete="new-password" required minLength={10} className={field} /></div>
          <button data-allow className="btn btn-solid justify-self-start">Change password</button></form></section>

      {me.role === "admin" && (
        <section aria-labelledby="lg"><h2 id="lg" className="text-2xl">Logins</h2>
          <p className="mt-1 text-sm text-stone max-w-2xl"><b>Admin</b> can change everything. <b>Manager</b> handles bookings, payments, customers and messages, but not settings, services, staff or logins. <b>Read-only</b> can look at bookings, payments, customers, reports and messages but cannot change, confirm, export or delete anything.</p>
          <ul className="mt-4 border-y border-champagne divide-y divide-champagne text-sm">
            {logins.map((u) => (
              <li key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <span><b className="font-medium break-all">{u.email}</b> · {u.role}{!u.is_active && <span className="text-red-900"> · deactivated</span>}<span className="block text-xs text-stone">{u.last_login_at ? `Last sign-in ${fmtDate(new Date(u.last_login_at))}, ${fmtTime(new Date(u.last_login_at))}` : "Never signed in"}</span></span>
                {u.id !== me.id && <form action={toggleLoginAction}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="active" value={u.is_active ? "0" : "1"} /><button className="btn btn-line">{u.is_active ? "Deactivate" : "Re-activate"}</button></form>}
              </li>
            ))}
          </ul>
          <details className={`${box} mt-6`}><summary className="cursor-pointer text-lg">Add a login</summary>
            <form action={createLoginAction} className="mt-4 grid gap-5 sm:grid-cols-2 max-w-2xl">
              <div><L htmlFor="u-e">Email</L><input id="u-e" name="email" type="email" required autoComplete="off" className={field} /></div>
              <div><L htmlFor="u-r">Role</L><select id="u-r" name="role" className={field} defaultValue="manager"><option value="viewer">Read-only (view only)</option><option value="manager">Manager</option><option value="admin">Admin</option></select></div>
              <div className="sm:col-span-2"><L htmlFor="u-p">Temporary password (at least 10 characters)</L><input id="u-p" name="password" type="password" required minLength={10} autoComplete="new-password" className={field} /></div>
              <button className="btn btn-solid justify-self-start">Create login</button></form></details>
        </section>
      )}
    </div>
  );
}
