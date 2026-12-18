import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getTag, listAccounts, listCategories, listTransactions, tagBreakdown, tagCandidates } from "@/lib/data/finance";
import { todayKyiv } from "@/lib/dates";
import { isUuid } from "@/lib/ids";
import { uah } from "@/lib/money";
import { deleteTagAction, editTagAction, markTagAction } from "../../actions";
import { DeleteButton } from "../../action-form";
import { TxDays } from "../../tx-list";
import { AddTx, Shell } from "../../ui";
import { TagForm } from "../tag-form";
import { tagDates } from "../tag-dates";

// Одна мітка: скільки всього, на що (за категоріями), операції; за дні мітки — кнопка «позначити решту».

export const metadata: Metadata = { title: "Мітка" };

export default function TagPage({ params }: PageProps<"/finance/tags/[id]">) {
  return (
    <Shell current="/finance/tags">
      <Suspense fallback={<p className="fn-muted">Завантажую…</p>}>
        <Tag params={params} />
      </Suspense>
    </Shell>
  );
}

async function Tag({ params }: { params: PageProps<"/finance/tags/[id]">["params"] }) {
  await connection();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [tag, byCategory, txs, candidates, categories, accounts] = await Promise.all([
    getTag(id),
    tagBreakdown(id),
    listTransactions({ tagId: id }),
    tagCandidates(id),
    listCategories(),
    listAccounts(),
  ]);
  if (!tag) notFound();
  const top = Math.max(...byCategory.map((c) => c.total), 1);

  return (
    <>
      <Link href="/finance/tags" className="fn-up">‹ Мітки</Link>
      <header>
        <h1 className="fn-title">{tag.name}</h1>
        <div className="fn-muted" style={{ fontSize: 14, marginTop: 4 }}>{[tagDates(tag), `${tag.count} опер.`].filter(Boolean).join(" · ")}</div>
        <div className="fn-big">{uah(tag.spent)}</div>
      </header>

      {candidates.length > 0 && (
        <form action={markTagAction.bind(null, tag.id)} className="fn-todo" style={{ color: "var(--lime)", alignItems: "center" }}>
          <span>
            За ці дні ще {candidates.length} опер. без мітки
            <small className="fn-hint">{candidates.slice(0, 3).map((t) => t.description || "без опису").join(", ")}{candidates.length > 3 ? "…" : ""}</small>
          </span>
          <button className="fn-btn">Позначити</button>
        </form>
      )}

      {byCategory.length > 0 && (
        <section className="fn-sec">
          <h2>На що</h2>
          <ul className="fn-tagcats">
            {byCategory.map((c) => (
              <li key={c.category}>
                <div>
                  <span>{c.category}</span>
                  <b>{uah(c.total)}</b>
                </div>
                <i style={{ width: `${Math.max(2, Math.round((Math.max(c.total, 0) / top) * 100))}%` }} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="fn-sec">
        <h2>Операції</h2>
        {txs.length === 0 ? (
          <p className="fn-empty">Поки жодної. Познач операцію: відкрий її й упиши мітку «{tag.name}».</p>
        ) : (
          <TxDays txs={txs} categories={categories} />
        )}
      </section>

      <section className="fn-sec">
        <details className="fn-cat">
          <summary className="fn-todo" style={{ color: "var(--muted)" }}>
            <span>Змінити мітку</span>
            <span>›</span>
          </summary>
          <div className="fn-edit">
            <TagForm tag={tag} action={editTagAction.bind(null, tag.id)} />
            <div className="fn-actions" style={{ marginTop: 10 }}>
              <DeleteButton action={deleteTagAction.bind(null, tag.id)} message={`Видалити мітку «${tag.name}»? Операції лишаться, лише без мітки.`} />
            </div>
          </div>
        </details>
      </section>

      <AddTx categories={categories} accounts={accounts} today={todayKyiv()} />
    </>
  );
}
