import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ChannelList } from "@/app/news/views";
import { isNewsToken } from "@/lib/data/share";

export default function NewsSharePage({ params }: PageProps<"/n/[token]">) {
  return (
    <Suspense fallback={<div className="nw-loading" />}>
      <List params={params} />
    </Suspense>
  );
}

async function List({ params }: { params: PageProps<"/n/[token]">["params"] }) {
  await connection();
  const { token } = await params;
  if (!(await isNewsToken(token))) notFound();
  return <ChannelList base={`/n/${token}`} reader="share" manage={false} />;
}
