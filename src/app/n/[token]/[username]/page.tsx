import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelFeed } from "@/app/news/views";
import { isNewsToken } from "@/lib/data/share";

export default function NewsShareChannelPage({ params, searchParams }: PageProps<"/n/[token]/[username]">) {
  return (
    <Suspense fallback={<div className="nw-loading" />}>
      <Feed params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Feed({ params, searchParams }: Pick<PageProps<"/n/[token]/[username]">, "params" | "searchParams">) {
  await connection();
  const { token, username } = await params;
  if (!(await isNewsToken(token))) notFound();
  const before = Number((await searchParams).before) || undefined;
  return <ChannelFeed base={`/n/${token}`} reader="share" token={token} username={username} before={before} />;
}
