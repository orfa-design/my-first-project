"use client";

import { useTransition } from "react";

/** «Сховати» / «Повернути»: схована група не показується в нових місяцях, але її минулі суми лишаються. */
export function HideButton({ action, hidden }: { action: () => Promise<void>; hidden: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" className="fn-link" disabled={pending} onClick={() => start(action)}>
      {hidden ? "Повернути" : "Сховати"}
    </button>
  );
}
