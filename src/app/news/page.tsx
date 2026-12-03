import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import { getShareToken } from "@/lib/data/share";
import { ChannelList } from "./views";

export const metadata: Metadata = { title: "Новини" };

export default function NewsPage() {
  return (
    <Suspense fallback={<div className="nw-loading" />}>
      <OwnerList />
    </Suspense>
  );
}

async function OwnerList() {
  await connection();
  const token = await getShareToken("news");
  const h = await headers();
  const url = token ? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}/n/${token}` : null;
  return (
    <ChannelList
      base="/news"
      reader="owner"
      manage
      footer={
        url && (
          <div className="nw-share">
            <span>Посилання для читання без пароля (лише новини, нічого більше):</span>
            <input readOnly value={url} aria-label="Посилання на новини" />
          </div>
        )
      }
    />
  );
}
