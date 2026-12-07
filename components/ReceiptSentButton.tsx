"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { markReceiptSent, type SentState } from "@/lib/actions/payment";

export function ReceiptSentButton({ token }: { token: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<SentState, FormData>(markReceiptSent.bind(null, token) as never, { ok: false });
  useEffect(() => { if (state.ok) router.refresh(); }, [state.ok, router]);
  return (
    <form action={action}>
      <button className="btn btn-solid" disabled={pending}>{pending ? "Saving…" : "I’ve sent the receipt on WhatsApp"}</button>
      {state.error && <p role="alert" className="mt-3 text-sm text-red-800">{state.error}</p>}
    </form>
  );
}
