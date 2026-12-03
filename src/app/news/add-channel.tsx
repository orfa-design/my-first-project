"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/form";
import { addChannelAction } from "./actions";

export function AddChannel() {
  const [state, action, pending] = useActionState<FormState, FormData>(addChannelAction, {});
  return (
    <form action={action} className="nw-add">
      <input name="channel" placeholder="t.me/назва або @назва" autoComplete="off" required readOnly={pending} />
      <button disabled={pending}>{pending ? "Додаю…" : "+ канал"}</button>
      {state.error && <p className="nw-error">{state.error}</p>}
    </form>
  );
}
