import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/auth";
import { AdminLoginForm } from "@/components/AdminLoginForm";

export default async function Login() {
  if (await getAdmin()) redirect("/admin/payments");
  // Production set-up check: names only, never values. Saves a trip to the host's logs.
  const missing = process.env.NODE_ENV === "production" ? ["SESSION_SECRET", "DATABASE_URL"].filter((k) => !process.env[k]) : [];
  return (
    <div className="pt-8">
      <h1 className="text-3xl mb-8">Sign in</h1>
      {missing.length > 0 && <p role="alert" className="mb-6 max-w-md border border-bronze p-3 text-sm">Server set-up is incomplete. Missing environment variable{missing.length > 1 ? "s" : ""}: <strong>{missing.join(", ")}</strong>. Add {missing.length > 1 ? "them" : "it"} in the host settings and redeploy.</p>}
      <AdminLoginForm />
      {process.env.NODE_ENV !== "production" && (
        <p className="mt-10 text-xs text-stone max-w-sm">Local development default: <code>admin@bellissimo.local</code> / <code>bellissimo-dev</code> (created on first sign-in unless ADMIN_EMAIL / ADMIN_PASSWORD are set).</p>
      )}
    </div>
  );
}
