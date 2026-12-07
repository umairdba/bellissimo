"use client";
import { useState } from "react";
import { rescheduleAction } from "@/lib/actions/manage";
import { SlotPicker } from "./SlotPicker";
import { field, L } from "./ui";

export function RescheduleForm({ id, today, maxDate, startDate, staffId }: { id: string; today: string; maxDate: string; startDate: string; staffId: number }) {
  const [date, setDate] = useState(startDate < today ? today : startDate);
  const [staff, setStaff] = useState(String(staffId));
  return (
    <form action={rescheduleAction} className="space-y-5">
      <input type="hidden" name="id" value={id} />
      <div className="max-w-xs"><L htmlFor="rs-date">New date</L><input id="rs-date" name="date" type="date" min={today} max={maxDate} value={date} onChange={(e) => setDate(e.target.value)} className={field} required /></div>
      <SlotPicker date={date} exclude={id} staffId={staff} onStaff={setStaff} />
      <button className="btn btn-line">Move booking</button>
    </form>
  );
}
