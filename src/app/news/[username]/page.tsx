import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelFeed } from "../views";

export const metadata: Metadata = { title: "Новини" };

export default function NewsChannelPage({ params, searchParams }: PageProps<"/news/[username]">) {
  return (
    <Suspense fallback={<div className="nw-loading" />}>
      <Feed params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Feed({ params, searchParams }: Pick<PageProps<"/news/[username]">, "params" | "searchParams">) {
  await connection();
  const { username } = await params;
  const before = Number((await searchParams).before) || undefined;
  return <ChannelFeed base="/news" reader="owner" token={null} username={username} before={before} />;
}
