import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Prose } from "@/components/ui";
import { listSomeday, listTags } from "@/lib/data/calendar";
import { todayKyiv } from "@/lib/dates";
import { CalendarShell } from "../shell";
import { SomedayList } from "../someday-list";

// «Колись»: місця й задуми без дати. Окремо від календаря, щоб довгий список не розривав дні.

export const metadata: Metadata = { title: "Колись" };

export default function SomedayPage() {
  return (
    <CalendarShell active="/calendar/someday">
      <Someday />
    </CalendarShell>
  );
}

async function Someday() {
  await connection();
  const [items, tags] = await Promise.all([listSomeday(), listTags()]);
  return (
    <>
      <header className="cal-head">
        <Link href="/" className="cal-back">← Усі розділи</Link>
        <h1>Колись</h1>
      </header>
      <SomedayList
        items={items}
        tags={tags}
        today={todayKyiv()}
        notes={Object.fromEntries(items.filter((i) => i.note).map((i) => [i.id, <Prose key={i.id}>{i.note ?? ""}</Prose>]))}
      />
    </>
  );
}
