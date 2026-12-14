"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import type { FormState } from "@/lib/form";

/**
 * Форма над серверною дією: показує помилку, а після успіху закриває розгорнутий блок
 * (<details>), у якому лежить, і очищає поля (reset — для форм додавання).
 */
export function ActionForm({
  action,
  children,
  reset = false,
  className = "fn-form",
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode;
  reset?: boolean;
  className?: string;
}) {
  const [state, run, pending] = useActionState(async (prev: FormState, formData: FormData) => {
    const next = await action(prev, formData);
    return { ...next, done: !next.error ? Date.now() : undefined };
  }, {} as FormState & { done?: number });
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.done || !ref.current) return;
    if (reset) ref.current.reset();
    ref.current.closest("details")?.removeAttribute("open");
  }, [state.done, reset]);

  return (
    <form ref={ref} action={run} className={className} aria-busy={pending}>
      {children}
      {state.error && <p className="fn-error">{state.error}</p>}
    </form>
  );
}

/** Кнопка видалення з підтвердженням. */
export function DeleteButton({ action, message }: { action: () => Promise<unknown>; message: string }) {
  return (
    <button
      type="button"
      className="fn-link danger"
      onClick={async () => {
        if (confirm(message)) await action();
      }}
    >
      Видалити
    </button>
  );
}
