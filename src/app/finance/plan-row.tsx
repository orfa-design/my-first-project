"use client";

import Link from "next/link";
import { useRef, useTransition, type ReactNode } from "react";
import type { FinPlanItem } from "@/lib/types";

/**
 * Рядок «Заплановано»: натиснула — під ним кнопки; після дії чи «Закрити» рядок згортається.
 * Регулярний платіж позначається тут же (лише найближчий період; скасувати — останній сплачений).
 */
export function PlanRow({ item: x, row, onPaid, onUnpaid, onDelete }: {
  item: FinPlanItem;
  row: ReactNode;
  onPaid: () => Promise<void>;
  onUnpaid: () => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [pending, start] = useTransition();
  const close = () => ref.current?.removeAttribute("open");
  const run = (action: () => Promise<void>) =>
    start(async () => {
      await action();
      close();
    });
  return (
    <li className={x.paid ? "fn-plan-paid" : undefined}>
      <details ref={ref} className="fn-tx">
        <summary className="fn-row">{row}</summary>
        <div className="fn-actions fn-plan-acts" aria-busy={pending}>
          {x.toggle &&
            (x.paid ? (
              <button type="button" className="fn-btn" disabled={pending} onClick={() => run(onUnpaid)}>Скасувати «сплачено»</button>
            ) : (
              <button type="button" className="fn-btn" disabled={pending} onClick={() => run(onPaid)}>✓ Сплачено</button>
            ))}
          {!x.toggle && x.source === "recurring" && !x.paid && <span className="fn-hint">Спершу — попередній період цього платежу.</span>}
          {x.source === "recurring" && <Link href="/finance/recurring" className="fn-link">Змінити платіж</Link>}
          {onDelete && (
            <button
              type="button"
              className="fn-link danger"
              disabled={pending}
              onClick={() => confirm(`Видалити «${x.title}» із запланованого?`) && run(onDelete)}
            >
              Видалити
            </button>
          )}
          <button type="button" className="fn-link" onClick={close}>Закрити</button>
        </div>
      </details>
    </li>
  );
}
