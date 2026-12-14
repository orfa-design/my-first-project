// Гроші у фінансах зберігаються в копійках; тут — показ у гривнях.

const whole = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1842000 → «18 420 ₴»; exact — з копійками, якщо вони є (431.65). */
export function uah(kop: number, opts: { exact?: boolean; sign?: "+" | "−" } = {}): string {
  const value = Math.abs(kop) / 100;
  const text = opts.exact && kop % 100 !== 0 ? exact.format(value) : whole.format(Math.round(value));
  return `${opts.sign ?? (kop < 0 ? "−" : "")}${text} ₴`;
}

/** Копійки → рядок для поля форми: 43165 → «431.65», 30000 → «300». */
export function uahInput(kop: number): string {
  return kop % 100 === 0 ? String(kop / 100) : (kop / 100).toFixed(2);
}
