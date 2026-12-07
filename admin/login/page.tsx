import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/auth";
import { AdminLoginForm } from "@/components/AdminLoginForm";

export default async function Login() {
  if (await getAdmin()) redirect("/admin/payments");
  return (
    <div className="pt-8">
      <h1 className="text-3xl mb-8">Sign in</h1>
      <AdminLoginForm />
      {process.env.NODE_ENV !== "production" && (
        <p className="mt-10 text-xs text-stone max-w-sm">Local development default: <code>admin@bellissimo.local</code> / <code>bellissimo-dev</code> (created on first sign-in unless ADMIN_EMAIL / ADMIN_PASSWORD are set).</p>
      )}
    </div>
  );
}
