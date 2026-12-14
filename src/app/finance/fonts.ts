import { Inter, Unbounded } from "next/font/google";

// Оформлення «Графіт»: великі цифри й заголовки — Unbounded, текст — Inter.
// Обидва — змінні шрифти: без переліку товщин (запит із кількома товщинами ламає збірку на Vercel).
export const finTitle = Unbounded({ subsets: ["latin", "cyrillic"], variable: "--fn-title" });
export const finText = Inter({ subsets: ["latin", "cyrillic"], variable: "--fn-text" });
