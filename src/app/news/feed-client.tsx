"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { markReadAction } from "./actions";

/**
 * Стрічка каналу: при відкритті прокручує до першого непрочитаного (або в кінець),
 * а пости, до яких догорнули, позначає прочитаними.
 */
export function FeedReader({
  token,
  channelId,
  lastRead,
  children,
}: {
  token: string | null;
  channelId: string;
  lastRead: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const maxSeen = useRef(lastRead);
  const sent = useRef(lastRead);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // Старіші пости («Показати раніші») — без прокрутки, читаємо згори.
    if (lastRead !== Number.MAX_SAFE_INTEGER) {
      const posts = root.querySelectorAll<HTMLElement>(".nw-post");
      const target = root.querySelector<HTMLElement>(".nw-sep") ?? posts[posts.length - 1];
      target?.scrollIntoView({ block: target.classList.contains("nw-sep") ? "start" : "end" });
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      if (maxSeen.current > sent.current) {
        sent.current = maxSeen.current;
        markReadAction(token, channelId, maxSeen.current).catch(() => {});
      }
    };
    // Пост прочитано, коли його низ з'явився на екрані.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = Number((e.target as HTMLElement).dataset.id);
          if (id > maxSeen.current) maxSeen.current = id;
          io.unobserve(e.target);
        }
        clearTimeout(timer);
        timer = setTimeout(flush, 700);
      },
      { threshold: 0 },
    );
    root.querySelectorAll<HTMLElement>(".nw-post-end").forEach((el) => {
      if (Number(el.dataset.id) > lastRead) io.observe(el);
    });
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      io.disconnect();
      clearTimeout(timer);
      flush();
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [token, channelId, lastRead]);

  return <div ref={ref}>{children}</div>;
}

/** Довгий текст поста згорнуто до кількох рядків; «Читати далі» розгортає. */
export function PostText({ html }: { html: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight > el.clientHeight + 4) setLong(true);
  }, []);
  return (
    <>
      <div ref={ref} className={`nw-text ${open ? "open" : ""}`} dangerouslySetInnerHTML={{ __html: html }} />
      {long && !open && (
        <button type="button" className="nw-more" onClick={() => setOpen(true)}>
          Читати далі
        </button>
      )}
    </>
  );
}
