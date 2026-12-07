import { pool } from "./db";

export interface SalonInfo {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  whatsapp: string | null;
  social: { facebook?: string; instagram?: string };
  hours: { days: Record<string, [string, string]> };
  advancePkr: number;
  policyText: string;
}

export async function getSalon(): Promise<SalonInfo> {
  const [s, b] = await Promise.all([
    pool.query<{ key: string; value: unknown }>("SELECT key, value FROM settings"),
    pool.query<{ address: string; phone: string; email: string }>(
      "SELECT address, phone, email FROM branches WHERE is_active ORDER BY id LIMIT 1",
    ),
  ]);
  const v = Object.fromEntries(s.rows.map((r) => [r.key, r.value])) as Record<string, any>;
  const br = b.rows[0];
  return {
    name: v["salon.name"], tagline: v["salon.tagline"],
    address: br.address, phone: br.phone, email: br.email,
    whatsapp: v["salon.whatsapp"] ?? null,
    social: v["salon.social"] ?? {},
    hours: v["salon.hours"],
    advancePkr: v["booking.advance_pkr"],
    policyText: v["booking.policy_text"],
  };
}

export interface PaymentMethods {
  placeholder: boolean;
  bank_transfer: { enabled: boolean; bank: string; account_title: string; iban: string };
  easypaisa: { enabled: boolean; number: string; account_title: string };
  jazzcash: { enabled: boolean; number: string; account_title: string };
}

export async function getPaymentMethods(): Promise<PaymentMethods> {
  const { rows } = await pool.query<{ value: PaymentMethods }>("SELECT value FROM settings WHERE key = 'payment.methods'");
  return rows[0].value;
}

/** WhatsApp number that receives payment receipts (digits only, international format, no +). */
export async function getReceiptWhatsapp(): Promise<{ number: string; placeholder: boolean }> {
  const { rows } = await pool.query<{ value: { number: string; placeholder: boolean } }>("SELECT value FROM settings WHERE key = 'payment.whatsapp'");
  return rows[0]?.value ?? { number: "", placeholder: true };
}
