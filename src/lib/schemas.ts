import { z } from "zod";

// Спільні схеми для форм вебзастосунку та CLI для AI (scripts/hub.ts).
// Усі поля, крім назви, необов'язкові: невідоме просто не заповнюється.

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullish();

const isoDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата має бути у форматі РРРР-ММ-ДД").nullable())
  .nullish();

const time = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Час має бути у форматі ГГ:ХХ").nullable())
  .nullish();

const optionalId = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.uuid("Некоректний ідентифікатор").nullable())
  .nullish();

export const TASK_STATUSES = ["not_started", "in_progress", "submitted", "completed", "needs_revision"] as const;
export const OPEN_TASK_STATUSES = ["not_started", "in_progress", "needs_revision"] as const;
export const PRIORITIES = ["low", "normal", "high"] as const;
export const CONTROL_FORMS = ["exam", "credit", "diff_credit", "other"] as const;
export const CLASS_KINDS = ["lecture", "practice", "lab", "consultation", "exam", "credit", "diff_credit", "other"] as const;
/** Види занять, що є підсумковим контролем (екзамен, залік). */
export const CONTROL_KINDS = ["exam", "credit", "diff_credit"] as const;
export const CLASS_STATUSES = ["scheduled", "cancelled"] as const;

const emptyToNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? null : v), schema.nullish());

export const semesterInput = z.object({
  name: z.string().trim().min(1, "Вкажіть назву семестру"),
  starts_on: isoDate,
  ends_on: isoDate,
  session_starts_on: isoDate,
  session_ends_on: isoDate,
  is_current: z.boolean().optional(),
  notes: optionalText,
});

export const subjectInput = z.object({
  semester_id: optionalId,
  name: z.string().trim().min(1, "Вкажіть назву предмета"),
  code: optionalText,
  teacher_name: optionalText,
  teacher_contacts: optionalText,
  control_form: emptyToNull(z.enum(CONTROL_FORMS)),
  grading_rules: optionalText,
  admission_requirements: optionalText,
  notes: optionalText,
  /** Закрито: залік / екзамен складено, предмет не потребує уваги — приглушується в розкладі. */
  is_closed: z.boolean().optional(),
});

export const checklistItem = z.object({
  text: z.string().trim().min(1),
  done: z.boolean().default(false),
});

// Поля без значень за замовчуванням: потрібні для часткових оновлень,
// інакше .partial() підставив би status/checklist і перезаписав наявні дані.
const taskFields = z.object({
  subject_id: optionalId,
  title: z.string().trim().min(1, "Вкажіть назву завдання"),
  description: optionalText,
  due_date: isoDate,
  due_time: time,
  status: z.enum(TASK_STATUSES),
  priority: emptyToNull(z.enum(PRIORITIES)),
  submission_info: optionalText,
  result: optionalText,
  checklist: z.array(checklistItem),
  source_text: optionalText,
  source_url: optionalText,
  needs_review: z.boolean(),
});

export const taskInput = taskFields.extend({
  status: taskFields.shape.status.default("not_started"),
  checklist: taskFields.shape.checklist.default([]),
  needs_review: taskFields.shape.needs_review.default(false),
});

const requiredDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата має бути у форматі РРРР-ММ-ДД");

const optionalNumber = z.preprocess(
  (v) => (v === "" ? null : typeof v === "string" ? Number(v.replace(",", ".")) : v),
  z.number({ error: "Має бути число" }).finite().nullish(),
);

const classSessionFields = z.object({
  subject_id: optionalId,
  date: requiredDate,
  starts_at: time,
  ends_at: time,
  kind: z.enum(CLASS_KINDS),
  teacher_name: optionalText,
  location: optionalText,
  status: z.enum(CLASS_STATUSES),
  notes: optionalText,
  source_text: optionalText,
  source_url: optionalText,
  needs_review: z.boolean(),
});

export const classSessionInput = classSessionFields.extend({
  kind: classSessionFields.shape.kind.default("other"),
  status: classSessionFields.shape.status.default("scheduled"),
  needs_review: classSessionFields.shape.needs_review.default(false),
});

const assessmentFields = z.object({
  subject_id: optionalId,
  task_id: optionalId,
  class_session_id: optionalId,
  title: z.string().trim().min(1, "Вкажіть, що оцінювали"),
  score: optionalNumber,
  max_score: optionalNumber,
  result_text: optionalText,
  assessed_on: isoDate,
  teacher_comment: optionalText,
  source_text: optionalText,
  source_url: optionalText,
  needs_review: z.boolean(),
});

export const assessmentInput = assessmentFields.extend({
  needs_review: assessmentFields.shape.needs_review.default(false),
});

const optionalUrl = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.url({ protocol: /^https?$/, error: "Посилання має починатися з http:// або https://" }).nullable())
  .nullish();

const wishItemFields = z.object({
  title: z.string().trim().min(1, "Вкажіть, що хочете"),
  url: optionalUrl,
  image_url: optionalUrl,
  price: optionalText,
  note: optionalText,
  priority: emptyToNull(z.enum(PRIORITIES)),
  is_hidden: z.boolean(),
});

export const wishItemInput = wishItemFields.extend({ is_hidden: wishItemFields.shape.is_hidden.default(false) });
export const wishItemPatch = wishItemFields.partial();
export const wishListPatch = z.object({ title: z.string().trim().min(1, "Вкажіть назву"), intro: optionalText }).partial();

export const taskPatch = taskFields.partial();
export const classSessionPatch = classSessionFields.partial();
export const assessmentPatch = assessmentFields.partial();
export const subjectPatch = subjectInput.partial();
export const semesterPatch = semesterInput.partial();

export type SemesterInput = z.infer<typeof semesterInput>;
export type SubjectInput = z.infer<typeof subjectInput>;
export type TaskInput = z.infer<typeof taskInput>;
export type TaskPatch = z.infer<typeof taskPatch>;
export type SubjectPatch = z.infer<typeof subjectPatch>;
export type SemesterPatch = z.infer<typeof semesterPatch>;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type ClassSessionInput = z.infer<typeof classSessionInput>;
export type ClassSessionPatch = z.infer<typeof classSessionPatch>;
export type AssessmentInput = z.infer<typeof assessmentInput>;
export type AssessmentPatch = z.infer<typeof assessmentPatch>;
export type ClassKind = (typeof CLASS_KINDS)[number];
export type WishItemInput = z.infer<typeof wishItemInput>;
export type WishItemPatch = z.infer<typeof wishItemPatch>;
export type WishListPatch = z.infer<typeof wishListPatch>;
export type ClassStatus = (typeof CLASS_STATUSES)[number];
export type ChecklistItem = z.infer<typeof checklistItem>;

/** Перше повідомлення про помилку валідації — для показу у формі. */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  return issue ? issue.message : "Некоректні дані";
}

// Календар.

const calDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата має бути у форматі РРРР-ММ-ДД");

const calEventFields = z.object({
  title: z.string().trim().min(1, "Вкажіть назву"),
  /** Мітка події: «Подія», «Ідея», ім'я… Порожньо — звичайна подія. */
  tag: optionalText,
  date: calDate,
  time,
  place: optionalText,
  /** Місце — не адреса («на кухні»): без посилання на карту. */
  place_no_map: z.boolean(),
  note: optionalText,
  /** Сторінка події (квитки, афіша). */
  url: optionalUrl,
  /** Регулярна подія: дні тижня, 1 — пн … 7 — нд. */
  weekdays: z
    .array(z.number().int().min(1).max(7))
    .transform((d) => (d.length ? [...new Set(d)].sort() : null))
    .nullish(),
  repeat_until: isoDate,
  /** Подія на кілька днів: кінцева дата (включно) і час завершення. */
  end_date: isoDate,
  end_time: time,
});

export const calEventInput = calEventFields
  .extend({ place_no_map: calEventFields.shape.place_no_map.default(false) })
  .refine((e) => !e.end_date || e.end_date >= e.date, { message: "Кінцева дата не може бути раніше за початок", path: ["end_date"] })
  .refine((e) => !(e.end_date && e.weekdays), { message: "Подія не може бути водночас регулярною і на кілька днів", path: ["end_date"] });
export const calEventPatch = calEventFields.partial();
export const calSomedayInput = z.object({
  title: z.string().trim().min(1, "Що хочеться зробити?"),
  tag: optionalText,
  place: optionalText,
  place_no_map: z.boolean().default(false),
  url: optionalUrl,
  note: optionalText,
});
export const calSomedayPatch = z.object({
  title: z.string().trim().min(1, "Що хочеться зробити?"),
  tag: optionalText,
  place: optionalText,
  place_no_map: z.boolean(),
  url: optionalUrl,
  note: optionalText,
}).partial();
export type CalSomedayInput = z.infer<typeof calSomedayInput>;
export type CalSomedayPatch = z.infer<typeof calSomedayPatch>;
export const calTodoInput = z.object({ title: z.string().trim().min(1, "Що треба зробити?") });

// Списки (to-do).
const listText = z.string().trim().min(1, "Порожній пункт");
const listTitle = z.string().trim().min(1, "Вкажіть назву списку");
export const calListInput = z.object({
  title: listTitle,
  event_id: z.string().uuid("event_id — це id події з cal list").nullish(),
  items: z.array(listText).optional(),
  groups: z.array(z.object({ title: z.string().trim().min(1, "Вкажіть назву групи"), items: z.array(listText).optional() })).optional(),
});
export const calListPatch = z.object({ title: listTitle, event_id: z.string().uuid("event_id — це id події з cal list").nullable() }).partial();
export const calListAdd = z.object({ items: z.array(listText).min(1, "Немає пунктів"), group: optionalText });

export type CalEventInput = z.infer<typeof calEventInput>;
export type CalEventPatch = z.infer<typeof calEventPatch>;

export const calCycleInput = z.object({
  start_date: calDate,
  end_date: isoDate,
  note: optionalText,
}).refine((c) => !c.end_date || c.end_date >= c.start_date, { message: "Кінець не може бути раніше за початок", path: ["end_date"] });
export const calCyclePatch = z.object({ start_date: calDate, end_date: isoDate, note: optionalText }).partial();

// Фінанси. Суму передають у гривнях (числом чи рядком «1 234,50»), зберігаємо в копійках.

export const FIN_KINDS = ["expense", "refund", "income", "transfer", "ignored"] as const;
export const FIN_SOURCES = ["mono", "statement", "screenshot", "chat", "site"] as const;

const money = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    const n = typeof v === "number" ? v : Number(v.replace(/[\s ₴грн]/g, "").replace(",", "."));
    if (!Number.isFinite(n) || n === 0) {
      ctx.addIssue({ code: "custom", message: "Сума має бути числом, більшим за нуль" });
      return z.NEVER;
    }
    return Math.round(Math.abs(n) * 100);
  });

const finTxFields = z.object({
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата має бути у форматі РРРР-ММ-ДД"),
  time,
  /** Гривні; знак не важливий — напрям задає kind. */
  amount: money,
  kind: z.enum(FIN_KINDS),
  /** Назва рахунку: «Monobank», «ПриватБанк», «Готівка». */
  account: optionalText,
  // Без default тут: інакше в частковому оновленні (finTxPatch) порожній опис затирав би банківський.
  description: z.string().trim(),
  mcc: z.number().int().nullish(),
  /** Категорія: id, «Група / Підкатегорія» або назва. Без неї — спершу правила, інакше «Нерозібране». */
  category: optionalText,
  from_partner: z.boolean(),
  note: optionalText,
  source: z.enum(FIN_SOURCES),
  external_id: optionalText,
  recurring_id: optionalId,
  /** «За подіями»: до якого місяця бюджету віднести (РРРР-ММ); "" чи null — як за міткою або датою. */
  budget_month: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.string().regex(/^\d{4}-\d{2}$/, "Місяць має бути у форматі РРРР-ММ").transform((v) => `${v}-01`).nullable())
    .nullish(),
  needs_review: z.boolean(),
  /** Повернення: id витрати, за яку повернули. */
  refund_of: optionalId,
  /** Мітка (назва або id); нової назви — створиться. null — зняти. */
  tag: optionalText,
  /** Інвестиції (лише для переказів): in — вкладення, out — повернення вкладеного; null — звичайний переказ. */
  /** Позиція (облігація) з fin invest list. */
  investment_id: optionalId,
  invest: z
    .enum(["in", "out", ""])
    .transform((v) => (v === "" ? null : v))
    .nullish(),
});

export const finTxInput = finTxFields.extend({
  description: finTxFields.shape.description.default(""),
  from_partner: finTxFields.shape.from_partner.default(false),
  source: finTxFields.shape.source.default("chat"),
  needs_review: finTxFields.shape.needs_review.default(false),
});
export const finTxPatch = finTxFields.omit({ external_id: true }).partial();
export type FinTxInput = z.infer<typeof finTxInput>;
export type FinTxPatch = z.infer<typeof finTxPatch>;

export const finCategoryInput = z.object({
  name: z.string().trim().min(1, "Вкажіть назву").refine((v) => !v.includes("/"), "Назва без «/»"),
  /** Назва групи (для підкатегорії); без неї — сама група. */
  parent: optionalText,
  kind: z.enum(["expense", "income"]).default("expense"),
});
export type FinCategoryInput = z.infer<typeof finCategoryInput>;

const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата має бути у форматі РРРР-ММ-ДД").nullable())
  .nullish();

const finTagFields = z.object({
  name: z.string().trim().min(1, "Вкажіть назву").max(60),
  /** Дні поїздки чи проєкту — за бажанням. */
  start_date: optionalDate,
  end_date: optionalDate,
});
const datesInOrder = (t: { start_date?: string | null; end_date?: string | null }) => !t.end_date || !t.start_date || t.end_date >= t.start_date;
export const finTagInput = finTagFields.refine(datesInOrder, "Кінець раніше за початок");
export const finTagPatch = finTagFields.partial().refine(datesInOrder, "Кінець раніше за початок");
export type FinTagInput = z.infer<typeof finTagInput>;
export type FinTagPatch = z.infer<typeof finTagPatch>;

export const finRuleInput = z.object({
  pattern: z.string().trim().min(2, "Шаблон — хоча б 2 символи").transform((v) => v.toLowerCase()),
  category: optionalText,
  kind: z.enum(FIN_KINDS).nullish(),
});
export type FinRuleInput = z.infer<typeof finRuleInput>;

const finRecurringFields = z.object({
  title: z.string().trim().min(1, "Вкажіть назву"),
  amount: money,
  category: optionalText,
  every_months: z.coerce.number().int().min(1).max(24),
  next_date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Дата має бути у форматі РРРР-ММ-ДД"),
  installments_left: z.coerce.number().int().min(0).nullish(),
  match: optionalText.transform((v) => (v ? v.toLowerCase() : v)),
  note: optionalText,
  active: z.boolean(),
});
export const finRecurringInput = finRecurringFields.extend({
  every_months: finRecurringFields.shape.every_months.default(1),
  active: finRecurringFields.shape.active.default(true),
});
export const finRecurringPatch = finRecurringFields.partial();
export type FinRecurringInput = z.infer<typeof finRecurringInput>;
export type FinRecurringPatch = z.infer<typeof finRecurringPatch>;

/** «Заплановано»: разова майбутня витрата. Місяць (РРРР-ММ) або дата — що відомо; з датою місяць береться з неї. */
const finPlannedFields = z.object({
  title: z.string().trim().min(1, "Вкажіть назву"),
  amount: money,
  month: z.string().trim().regex(/^\d{4}-\d{2}$/, "Місяць має бути у форматі РРРР-ММ").nullish(),
  due_date: optionalDate,
  category: optionalText,
  match: optionalText.transform((v) => (v ? v.toLowerCase() : v)),
  note: optionalText,
  paid: z.boolean(),
});
export const finPlannedInput = finPlannedFields
  .extend({ paid: finPlannedFields.shape.paid.default(false) })
  .refine((v) => v.month || v.due_date, { message: "Вкажіть місяць (РРРР-ММ) або дату", path: ["month"] });
export const finPlannedPatch = finPlannedFields.partial();
export type FinPlannedInput = z.infer<typeof finPlannedInput>;
export type FinPlannedPatch = z.infer<typeof finPlannedPatch>;

/** Ліміт на місяць: назва, сума, категорії (групи — разом із підкатегоріями). */
const finLimitGroupFields = z.object({
  title: z.string().trim().min(1, "Вкажіть назву").max(80),
  categories: z.array(z.string().trim().min(1)).min(1, "Оберіть хоча б одну категорію"),
  hidden: z.boolean(),
});
export const finLimitGroupInput = finLimitGroupFields.omit({ hidden: true });
export const finLimitGroupPatch = finLimitGroupFields.partial();
export type FinLimitGroupInput = z.infer<typeof finLimitGroupInput>;
export type FinLimitGroupPatch = z.infer<typeof finLimitGroupPatch>;
/** Сума ліміту на місяць; порожньо чи 0 — цього місяця без ліміту. */
export const finLimitAmount = z.union([z.literal("").transform(() => null), z.literal(0).transform(() => null), money]);
