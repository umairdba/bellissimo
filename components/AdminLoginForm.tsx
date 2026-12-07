"use client";
import { useActionState } from "react";
import { login, type LoginState } from "@/lib/actions/admin";

const field = "w-full bg-transparent border-0 border-b border-ink/40 py-3 text-base focus:border-bronze focus:outline-none";

export function AdminLoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  return (
    <form action={action} className="space-y-6 max-w-sm">
      <div><label className="eyebrow" htmlFor="email">Email</label><input id="email" name="email" type="email" required defaultValue={state.email} autoComplete="username" className={field} /></div>
      <div><label className="eyebrow" htmlFor="password">Password</label><input id="password" name="password" type="password" required autoComplete="current-password" className={field} /></div>
      {state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
      <button className="btn btn-solid" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
