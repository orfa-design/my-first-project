import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { listAccounts, listCategories, listTags } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { uah } from "@/lib/money";
import { AddTx, Shell } from "../ui";
import { TagForm } from "./tag-form";
import { tagDates } from "./tag-dates";

// Мітки: поїздки й проєкти поверх категорій — скільки пішло на кожну.

export const metadata: Metadata = { title: "Мітки" };

export default function TagsPage() {
  return (
    <Shell current="/finance/tags">
      <h1 className="fn-title">Мітки</h1>
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Tags />
      </Suspense>
    </Shell>
  );
}

async function Tags() {
  await connection();
  const [tags, categories, accounts] = await Promise.all([listTags(), listCategories(), listAccounts()]);
  const today = todayKyiv();
  return (
    <>
      <p className="fn-muted" style={{ marginTop: 6, fontSize: 14 }}>
        Мітка зшиває витрати різних категорій однієї поїздки чи проєкту. Повернення від інших віднімаються.
      </p>
      <section className="fn-sec">
        {tags.length === 0 ? (
          <p className="fn-empty">Міток ще немає. Створи першу нижче або напиши Claude: «познач усе з 3 по 10 березня як ✈️ Мадейра».</p>
        ) : (
          <ul>
            {tags.map((t) => (
              <li key={t.id}>
                <Link href={`/finance/tags/${t.id}`} className="fn-row">
                  <span className="n">
                    {t.name}
                    <small>{[tagDates(t), `${t.count} опер.`].filter(Boolean).join(" · ")}</small>
                  </span>
                  <b>{uah(t.spent)}</b>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="fn-sec">
        <details className="fn-cat">
          <summary className="fn-todo" style={{ color: "var(--lime)" }}>
            <span>+ Мітка</span>
            <span>›</span>
          </summary>
          <div className="fn-edit">
            <TagForm />
          </div>
        </details>
      </section>

      <AddTx categories={categories} accounts={accounts} today={today} />
    </>
  );
}
