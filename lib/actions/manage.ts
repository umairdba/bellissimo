"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canWrite, getAdmin, startSession, type Admin } from "../auth";
import { BookingError, READ_ONLY } from "../errors";
import { saveBookingRules, saveHours, savePayments, saveProfile } from "../admin/settings";
import { saveCategory, saveService } from "../admin/catalog";
import { addTimeOff, removeTimeOff, saveSchedule, saveStaff } from "../admin/staff";
import { cancelAppointment, completeAppointment, createManualBooking, markNoShow, rescheduleAppointment, setMessageHandled } from "../admin/appointments";
import { changePassword, createStaffLogin, setLoginActive } from "../admin/users";
import { bool } from "../admin/common";
import { clearDemo, loadDemo } from "../admin/demo";
import { saveOfferSettings, savePackage, saveVoucher } from "../admin/offers";
import { decideRequest } from "../admin/requests";
import { addManualReview, deleteReview, setReviewStatus } from "../admin/reviews";
import { deleteSlowRule, saveBanner, saveFeatures, saveSlowRule } from "../admin/features";
import { markReminded } from "../admin/reminders";
import { addExpense, deleteExpense, moveStock, saveProduct } from "../admin/business";
import { savePerkSettings, savePlan, sellMembership, setBirthday, setWaitStatus } from "../admin/perks";
import { archiveOld, cutoffFor, deleteOld, restoreArchived } from "../admin/retention";

const obj = (f: FormData) => Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string")) as Record<string, string>;
const nums = (f: FormData, k: string) => f.getAll(k).map(Number);

/** Only ever redirect back inside /admin. */
function safeBack(f: FormData, fallback: string) {
  const b = String(f.get("back") ?? "");
  return /^\/admin(\/[A-Za-z0-9\-_/]*)?(#[A-Za-z0-9\-_]+)?$/.test(b) ? b : fallback;
}
function withParam(path: string, k: string, v: string) {
  const [base, hash] = path.split("#");
  return `${base}${base.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}${hash ? "#" + hash : ""}`;
}

async function run(role: "admin" | "manager" | "viewer", back: string, done: string, fn: (a: Admin) => Promise<string | { to?: string; done?: string } | void>, selfService = false): Promise<never> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (!canWrite(admin) && !selfService) redirect(withParam(back, "error", READ_ONLY));
  if (role === "admin" && admin.role !== "admin") redirect("/admin?error=" + encodeURIComponent("That action is for the salon owner/admin only."));
  let to: string;
  try {
    const r = await fn(admin);
    const dest = typeof r === "string" ? r : r?.to ?? back;
    to = withParam(dest, "done", (typeof r === "object" && r?.done) || done);
  } catch (e) {
    if (e instanceof BookingError) to = withParam(back, "error", e.message);
    else { console.error("[admin action]", e); to = withParam(back, "error", "Something went wrong. Nothing was changed. Please try again."); }
  }
  revalidatePath("/", "layout");
  redirect(to);
}

// ---- settings (owner/admin) ----
export async function saveProfileAction(f: FormData) { await run("admin", "/admin/settings", "Salon details saved.", (a) => saveProfile(a.id, obj(f))); }
export async function saveHoursAction(f: FormData) { await run("admin", "/admin/settings#hours", "Opening hours saved.", (a) => saveHours(a.id, obj(f))); }
export async function saveBookingAction(f: FormData) { await run("admin", "/admin/settings#booking", "Booking rules saved.", (a) => saveBookingRules(a.id, obj(f))); }
export async function savePaymentsAction(f: FormData) { await run("admin", "/admin/settings#payments", "Payment details saved. They are live on the booking page now.", (a) => savePayments(a.id, obj(f))); }

// ---- services (owner/admin) ----
export async function saveServiceAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", safeBack(f, "/admin/services"), id ? "Service saved." : "Service added.", async (a) => {
    const sid = await saveService(a.id, id, { ...(obj(f) as any), active: f.get("active") ?? "off", staffIds: f.has("staffMarker") ? nums(f, "staffIds") : undefined });
    return `/admin/services#svc-${sid}`;
  });
}
export async function saveCategoryAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", "/admin/services", id ? "Category saved." : "Category added.", (a) => saveCategory(a.id, id, { ...(obj(f) as any), active: f.get("active") ?? "off" }).then(() => undefined));
}

// ---- staff (owner/admin) ----
export async function saveStaffAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", id ? `/admin/staff/${id}` : "/admin/staff", id ? "Stylist saved." : "Stylist added. Set their weekly schedule below.", async (a) => {
    const sid = await saveStaff(a.id, id, { ...(obj(f) as any), active: f.get("active") ?? "off", serviceIds: nums(f, "serviceIds") });
    return `/admin/staff/${sid}`;
  });
}
export async function saveScheduleAction(f: FormData) {
  const id = Number(f.get("id"));
  await run("admin", `/admin/staff/${id}#schedule`, "Weekly schedule saved.", (a) => saveSchedule(a.id, id, obj(f)));
}
export async function addTimeOffAction(f: FormData) {
  const staffId = Number(f.get("staffId")) || null;
  await run("admin", safeBack(f, "/admin/staff"), "Time off added.", async (a) => {
    const r = await addTimeOff(a.id, { staffId, from: String(f.get("from") ?? ""), to: String(f.get("to") || f.get("from") || ""), startTime: String(f.get("startTime") ?? ""), endTime: String(f.get("endTime") ?? ""), reason: String(f.get("reason") ?? "") });
    if (r.conflicts > 0) return { done: `Time off added, but ${r.conflicts} existing booking(s) fall inside it. Please reschedule or cancel them.` };
  });
}
export async function removeTimeOffAction(f: FormData) {
  await run("admin", safeBack(f, "/admin/staff"), "Time off removed.", (a) => removeTimeOff(a.id, Number(f.get("id"))));
}

// ---- appointments (admin or manager) ----
export async function cancelAction(f: FormData) {
  const id = String(f.get("id") ?? "");
  await run("manager", `/admin/appointments/${id}`, "Booking cancelled.", (a) => cancelAppointment(a.id, id, String(f.get("reason") ?? ""), bool(f.get("refund"))));
}
export async function noShowAction(f: FormData) {
  const id = String(f.get("id") ?? "");
  await run("manager", `/admin/appointments/${id}`, "Marked as no-show.", (a) => markNoShow(a.id, id));
}
export async function completeAction(f: FormData) {
  const id = String(f.get("id") ?? "");
  await run("manager", `/admin/appointments/${id}`, "Marked as completed. Final receipt issued.", (a) => completeAppointment(a.id, id, { method: String(f.get("method") ?? ""), reference: String(f.get("reference") ?? "") }));
}
export async function rescheduleAction(f: FormData) {
  const id = String(f.get("id") ?? "");
  await run("manager", `/admin/appointments/${id}`, "Booking moved.", (a) => rescheduleAppointment(a.id, id, { date: String(f.get("date") ?? ""), time: String(f.get("time") ?? ""), staffId: Number(f.get("staffId")) || null }));
}
export async function createManualAction(f: FormData) {
  let dest = "/admin/appointments/new";
  await run("manager", "/admin/appointments/new", "Booking created.", async (a) => {
    const r = await createManualBooking(a.id, {
      serviceIds: nums(f, "serviceIds"), staffId: Number(f.get("staffId")) || null, date: String(f.get("date") ?? ""), time: String(f.get("time") ?? ""),
      name: String(f.get("name") ?? ""), phone: String(f.get("phone") ?? ""), email: String(f.get("email") ?? ""), notes: String(f.get("notes") ?? ""),
      advanceReceived: bool(f.get("advanceReceived")), method: String(f.get("method") ?? ""), reference: String(f.get("reference") ?? ""),
    });
    dest = `/admin/appointments/${r.id}`;
    return dest;
  });
}
export async function messageHandledAction(f: FormData) {
  await run("manager", "/admin/messages", f.get("handled") === "1" ? "Marked as handled." : "Reopened.", (a) => setMessageHandled(a.id, Number(f.get("id")), f.get("handled") === "1"));
}

// ---- account / logins ----
export async function changePasswordAction(f: FormData) {
  // Any login (including read-only) may change its own password. Every other session of this user is signed out; this one is renewed.
  await run("viewer", "/admin/account", "Password changed. Other devices were signed out.", async (a) => {
    await changePassword(a.id, String(f.get("current") ?? ""), String(f.get("next") ?? ""), String(f.get("confirm") ?? ""));
    await startSession(a.id);
  }, true);
}
export async function createLoginAction(f: FormData) {
  await run("admin", "/admin/account", "Login created.", (a) => createStaffLogin(a.id, { email: String(f.get("email") ?? ""), password: String(f.get("password") ?? ""), role: String(f.get("role") ?? "") }));
}
export async function toggleLoginAction(f: FormData) {
  await run("admin", "/admin/account", f.get("active") === "1" ? "Login re-activated." : "Login deactivated.", (a) => setLoginActive(a.id, String(f.get("id") ?? ""), f.get("active") === "1"));
}

// ---- offers, vouchers, packages (owner/admin) ----
export async function saveOfferSettingsAction(f: FormData) {
  await run("admin", "/admin/offers", "Offer settings saved.", (a) => saveOfferSettings(a.id, { ...obj(f), loyaltyOn: f.get("loyaltyOn") }));
}
export async function saveVoucherAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", "/admin/offers#vouchers", id ? "Voucher saved." : "Voucher created.", async (a) => {
    const vid = await saveVoucher(a.id, id, { ...obj(f), active: f.get("active") ?? (id ? "off" : "on") });
    return `/admin/offers/vouchers/${vid}`;
  });
}
export async function savePackageAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", "/admin/offers#packages", id ? "Package saved." : "Package created.", async (a) => {
    // a new package is live straight away; the "Active" box only exists when editing
    await savePackage(a.id, id, { ...(obj(f) as any), active: id ? (f.get("active") ?? "off") : "on", serviceIds: nums(f, "serviceIds") });
    return "/admin/offers#packages";
  });
}

// ---- customer requests, reviews (admin or manager) ----
export async function decideRequestAction(f: FormData) {
  const approve = f.get("decision") === "approve";
  await run("manager", "/admin/requests", approve ? "Approved and applied." : "Request declined.", (a) => decideRequest(a.id, Number(f.get("id")), approve, String(f.get("note") ?? ""), bool(f.get("refund"))));
}
export async function reviewStatusAction(f: FormData) {
  const status = String(f.get("status") ?? "");
  await run("manager", "/admin/reviews", status === "approved" ? "Review published." : status === "hidden" ? "Review hidden." : "Review updated.", (a) => setReviewStatus(a.id, Number(f.get("id")), status));
}
export async function deleteReviewAction(f: FormData) { await run("manager", "/admin/reviews", "Review deleted.", (a) => deleteReview(a.id, Number(f.get("id")))); }
export async function addReviewAction(f: FormData) { await run("manager", "/admin/reviews", "Testimonial added and published.", (a) => addManualReview(a.id, obj(f))); }

// ---- reminders ----
export async function reminderAction(f: FormData) {
  await run("manager", "/admin/reminders", f.get("undo") === "1" ? "Reminder un-marked." : "Marked as reminded.", (a) => markReminded(a.id, String(f.get("id") ?? ""), f.get("undo") === "1"));
}

// ---- sample data (owner/admin) ----
export async function loadDemoAction() {
  await run("admin", "/admin/data", "", async () => { const r = await loadDemo(); return { done: `Sample data loaded: ${r.customers} customers, ${r.appointments} bookings, ${r.reviews} reviews over the last 90 days. Remove it any time with "Remove sample data".` }; });
}
export async function clearDemoAction() {
  await run("admin", "/admin/data", "", async () => { await clearDemo(); return { done: "Sample data removed. Your real data was not touched." }; });
}

// ---- data retention (owner/admin) ----
export async function archiveAction(f: FormData) {
  await run("admin", "/admin/data", "", async (a) => {
    const n = await archiveOld(a.id, cutoffFor(String(f.get("preset") ?? ""), String(f.get("custom") ?? "")));
    return { done: `${n} old booking${n === 1 ? "" : "s"} archived. They are hidden from the bookings list but still count in reports and customer history.` };
  });
}
export async function unarchiveAction() { await run("admin", "/admin/data", "", async (a) => ({ done: `${await restoreArchived(a.id)} bookings restored.` })); }
export async function deleteOldAction(f: FormData) {
  await run("admin", "/admin/data", "", async (a) => {
    const r = await deleteOld(a.id, cutoffFor(String(f.get("preset") ?? ""), String(f.get("custom") ?? "")), { confirm: String(f.get("confirm") ?? ""), messages: bool(f.get("messages")), customers: bool(f.get("customers")), exported: bool(f.get("exported")) });
    return { done: `Deleted ${r.appointments} booking(s), ${r.messages} message(s), ${r.customers} customer(s).` };
  });
}

export async function saveFeaturesAction(f: FormData) {
  await run("admin", "/admin/features", "Feature settings saved.", (a) => saveFeatures(a.id, { styleFinder: f.get("styleFinder"), tryon: f.get("tryon"), slowHour: f.get("slowHour"), slowHourShow: f.get("slowHourShow") }));
}
export async function saveBannerAction(f: FormData) {
  await run("admin", "/admin/features", "Banner saved.", (a) => saveBanner(a.id, { enabled: f.get("enabled"), text: f.get("text"), link: f.get("link"), from: f.get("from"), to: f.get("to") }));
}
export async function saveSlowRuleAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", "/admin/slow-hours", id ? "Rule saved." : "Rule added.", async (a) => { await saveSlowRule(a.id, id, { ...obj(f), allServices: f.get("allServices"), active: f.get("active") ?? (id ? "off" : "on") }, nums(f, "days"), nums(f, "serviceIds")); });
}
export async function deleteSlowRuleAction(f: FormData) { await run("admin", "/admin/slow-hours", "Rule deleted.", (a) => deleteSlowRule(a.id, Number(f.get("id")))); }

// ---- money & stock ----
export async function addExpenseAction(f: FormData) { await run("admin", "/admin/expenses", "Expense recorded.", (a) => addExpense(a.id, obj(f))); }
export async function deleteExpenseAction(f: FormData) { await run("admin", "/admin/expenses", "Expense removed.", (a) => deleteExpense(a.id, Number(f.get("id")))); }
export async function saveProductAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", "/admin/inventory", id ? "Product saved." : "Product added.", (a) => saveProduct(a.id, id, { ...obj(f), active: f.get("active") ?? (id ? "off" : "on") }));
}
export async function moveStockAction(f: FormData) { await run("manager", "/admin/inventory", "Stock updated.", (a) => moveStock(a.id, obj(f))); }

// ---- club: memberships, birthdays, waiting list ----
export async function savePerkSettingsAction(f: FormData) {
  await run("admin", "/admin/club", "Settings saved.", (a) => savePerkSettings(a.id, { membership: f.get("membership"), birthday: f.get("birthday"), waitlist: f.get("waitlist"), birthdayPercent: f.get("birthdayPercent"), birthdayWindow: f.get("birthdayWindow") }));
}
export async function savePlanAction(f: FormData) {
  const id = Number(f.get("id")) || null;
  await run("admin", "/admin/club", id ? "Plan saved." : "Plan added.", (a) => savePlan(a.id, id, { ...obj(f), active: f.get("active") ?? (id ? "off" : "on") }));
}
export async function sellMembershipAction(f: FormData) {
  await run("manager", "/admin/club", "", async (a) => { const r = await sellMembership(a.id, obj(f)); return { done: `${r.plan} membership added for ${r.name}.` }; });
}
export async function setBirthdayAction(f: FormData) { await run("manager", "/admin/club", "Birthday saved.", async (a) => { await setBirthday(a.id, f.get("phone"), f.get("birthday")); }); }
export async function waitStatusAction(f: FormData) { await run("manager", "/admin/waitlist", "Updated.", (a) => setWaitStatus(a.id, Number(f.get("id")), String(f.get("status")))); }
