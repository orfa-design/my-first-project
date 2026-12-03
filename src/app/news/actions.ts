"use server";

import { refresh } from "next/cache";
import { requireSession } from "@/lib/auth";
import { addChannel, markRead, refreshChannel, removeChannel, getChannel, type NewsReader } from "@/lib/data/news";
import { isNewsToken } from "@/lib/data/share";
import type { FormState } from "@/lib/form";
import { channelUsername } from "@/lib/telegram";

/** Хто читає: власниця (за паролем) або той, у кого секретне посилання. */
async function readerFor(token: string | null): Promise<NewsReader> {
  if (token === null) {
    await requireSession();
    return "owner";
  }
  if (!(await isNewsToken(token))) throw new Error("Немає доступу");
  return "share";
}

export async function markReadAction(token: string | null, channelId: string, postId: number): Promise<void> {
  if (!Number.isInteger(postId) || postId <= 0) return;
  await markRead(await readerFor(token), channelId, postId);
}

export async function refreshChannelAction(token: string | null, username: string): Promise<void> {
  await readerFor(token);
  const channel = await getChannel(username);
  if (channel) await refreshChannel(channel);
  refresh();
}

export async function addChannelAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const username = channelUsername(String(formData.get("channel") ?? ""));
  if (!username) return { error: "Вставте посилання на канал (t.me/назва) або @назва" };
  try {
    await addChannel(username);
  } catch (err) {
    return { error: (err as Error).message };
  }
  refresh();
  return {};
}

export async function removeChannelAction(id: string): Promise<void> {
  await requireSession();
  await removeChannel(id);
  refresh();
}
