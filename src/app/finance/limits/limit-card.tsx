"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import type { FormState } from "@/lib/form";
import { uah, uahInput } from "@/lib/money";
import type { FinLimit } from "@/lib/types";

/**
 * Група лімітів у місяці. Із сумою — смужка «витрачено N з M», «ще можна» чи «понад ліміт»;
 * без суми — лише «витрачено». Сума вводиться просто тут і стосується лише цього місяця;
 * підказки з минулого місяця підставляють число одним дотиком.
 */
export function LimitCard({ limit: l, prevLabel, setAmount, children }: {
  limit: FinLimit;
  /** «у грудні» — для підказок. */
  prevLabel: string;
  setAmount: (prev: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [state, run, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const next = await setAmount(prev, fd);
    if (!next.error) setEditing(false);
    return next;
  }, {} as FormState);
  const fill = (kop: number) => {
    if (input.current) input.current.value = uahInput(kop);
    input.current?.focus();
  };

  const amount = l.amount;
  const share = amount ? l.spent / amount : 0;
  const tone = share > 1 ? "over" : share >= 0.8 ? "warn" : "";
  return (
    <li className={`fn-lim${amount === null ? " unset" : ""}`}>
      <div className="fn-lim-head">
        <div className="n">
          <b>{l.title}</b>
          <small>{l.categories.join(" · ") || "категорії видалено"}</small>
        </div>
        {!editing &&
          (amount === null ? (
            <button type="button" className="fn-link" onClick={() => setEditing(true)}>Задати ліміт</button>
          ) : (
            <button type="button" className="fn-lim-sum" onClick={() => setEditing(true)} aria-label="Змінити суму">
              {uah(amount)} <span>✎</span>
            </button>
          ))}
      </div>

      {editing && (
        <form action={run} className="fn-lim-editor">
          <div className="fn-lim-edit">
            <input ref={input} name="amount" inputMode="decimal" defaultValue={amount ? uahInput(amount) : ""} placeholder="Сума, ₴" autoFocus aria-label="Ліміт на місяць, ₴" />
            <button className="fn-btn" disabled={pending}>Зберегти</button>
            <button type="button" className="fn-link" onClick={() => setEditing(false)}>Скасувати</button>
          </div>
          <div className="fn-lim-hints">
            {l.prev_amount !== null && (
              <button type="button" className="fn-chip" onClick={() => fill(l.prev_amount!)}>
                як {prevLabel} <b>{uah(l.prev_amount)}</b>
              </button>
            )}
            {l.prev_spent > 0 && (
              <button type="button" className="fn-chip" onClick={() => fill(l.prev_spent)}>
                витратила {prevLabel} <b>{uah(l.prev_spent)}</b>
              </button>
            )}
            {amount !== null && (
              <button
                type="submit"
                className="fn-chip"
                disabled={pending}
                onClick={() => {
                  if (input.current) input.current.value = "";
                }}
              >
                без ліміту цього місяця
              </button>
            )}
          </div>
        </form>
      )}
      {state.error && <p className="fn-error">{state.error}</p>}

      {amount !== null && (
        <div className="fn-bar">
          <span className={tone} style={{ width: `${Math.min(share, 1) * 100}%` }} />
        </div>
      )}
      <div className="fn-lim-foot">
        <span>витрачено {uah(l.spent)}</span>
        {amount !== null && (
          <b className={tone}>{amount - l.spent >= 0 ? `ще можна ${uah(amount - l.spent)}` : `понад ліміт ${uah(l.spent - amount)}`}</b>
        )}
      </div>
      <details className="fn-lim-more">
        <summary>З чого склалося</summary>
        {children}
      </details>
    </li>
  );
}
