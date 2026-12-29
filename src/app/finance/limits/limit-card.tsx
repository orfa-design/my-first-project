"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { FormState } from "@/lib/form";
import { uah, uahInput } from "@/lib/money";
import type { FinLimit } from "@/lib/types";

/**
 * Картка ліміту: смужка «витрачено N з M», «ще можна» чи «понад ліміт».
 * «Змінити» — сума стає полем просто тут; зміна стосується лише цього місяця.
 */
export function LimitCard({ limit: l, edit, onDelete, children }: {
  limit: FinLimit;
  edit: (prev: FormState, formData: FormData) => Promise<FormState>;
  onDelete: () => Promise<void>;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [state, run, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const next = await edit(prev, fd);
    if (!next.error) setEditing(false);
    return next;
  }, {} as FormState);

  const left = l.amount - l.spent;
  const share = l.amount > 0 ? l.spent / l.amount : 0;
  const tone = share > 1 ? "over" : share >= 0.8 ? "warn" : "";
  return (
    <li className="fn-lim">
      <div className="fn-lim-head">
        <div className="n">
          <b>{l.title}</b>
          <small>{l.categories.join(" · ") || "категорії видалено"}</small>
        </div>
        {editing ? (
          <form action={run} className="fn-lim-edit">
            <input name="amount" inputMode="decimal" defaultValue={uahInput(l.amount)} autoFocus aria-label="Сума ліміту, ₴" />
            <button className="fn-btn" disabled={pending}>Зберегти</button>
            <button type="button" className="fn-link" onClick={() => setEditing(false)}>Скасувати</button>
          </form>
        ) : (
          <button type="button" className="fn-lim-sum" onClick={() => setEditing(true)} aria-label="Змінити суму">
            {uah(l.amount)} <span>✎</span>
          </button>
        )}
      </div>
      {state.error && <p className="fn-error">{state.error}</p>}
      <div className="fn-bar">
        <span className={tone} style={{ width: `${Math.min(share, 1) * 100}%` }} />
      </div>
      <div className="fn-lim-foot">
        <span>витрачено {uah(l.spent)}</span>
        <b className={tone}>{left >= 0 ? `ще можна ${uah(left)}` : `понад ліміт ${uah(-left)}`}</b>
      </div>
      <details className="fn-lim-more">
        <summary>З чого склалося</summary>
        {children}
        <button
          type="button"
          className="fn-link danger"
          onClick={async () => {
            if (confirm(`Видалити ліміт «${l.title}» з цього місяця?`)) await onDelete();
          }}
        >
          Видалити ліміт
        </button>
      </details>
    </li>
  );
}
