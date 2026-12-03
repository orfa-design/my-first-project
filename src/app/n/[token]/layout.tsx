import type { Metadata, Viewport } from "next";

// Новини за секретним посиланням: лише читання каналів, без пароля (proxy пропускає /n/).
export const metadata: Metadata = {
  title: "Новини",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Новини", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = { themeColor: "#0f1115" };

export default function NewsShareLayout({ children }: LayoutProps<"/n/[token]">) {
  return children;
}
