import type { ChecklistItem, ClassKind, ClassStatus, TaskStatus } from "./schemas";

export type Semester = {
  id: string;
  name: string;
  starts_on: string | null;
  ends_on: string | null;
  session_starts_on: string | null;
  session_ends_on: string | null;
  is_current: boolean;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
};

export type Subject = {
  id: string;
  semester_id: string | null;
  name: string;
  code: string | null;
  teacher_name: string | null;
  teacher_contacts: string | null;
  control_form: "exam" | "credit" | "diff_credit" | "other" | null;
  grading_rules: string | null;
  admission_requirements: string | null;
  notes: string | null;
  /** Залік / екзамен складено, предмет не потребує уваги. */
  is_closed: boolean;
  created_at: Date;
  updated_at: Date;
};

export type Task = {
  id: string;
  subject_id: string | null;
  title: string;
  description: string | null;
  due_date: string | null;
  due_time: string | null;
  status: TaskStatus;
  priority: "low" | "normal" | "high" | null;
  submission_info: string | null;
  result: string | null;
  checklist: ChecklistItem[];
  source_text: string | null;
  source_url: string | null;
  needs_review: boolean;
  created_at: Date;
  updated_at: Date;
};

/** Завдання разом із назвою предмета — для списків. */
export type TaskWithSubject = Task & {
  subject_name: string | null;
  /** Найближче практичне (чи лабораторне) заняття предмета — орієнтир для завдань без дедлайну. */
  next_practice_date?: string | null;
  next_practice_time?: string | null;
};

export type ClassSession = {
  id: string;
  subject_id: string | null;
  date: string;
  starts_at: string | null;
  ends_at: string | null;
  kind: ClassKind;
  teacher_name: string | null;
  location: string | null;
  status: ClassStatus;
  notes: string | null;
  source_text: string | null;
  source_url: string | null;
  needs_review: boolean;
  created_at: Date;
  updated_at: Date;
};

export type ClassSessionWithSubject = ClassSession & {
  subject_name: string | null;
  /** Завдання предмета за станом — щоб у розкладі було видно, що по ньому треба зробити і що вже здано. */
  /** Усі незавершені (не розпочато + у процесі + на доопрацюванні). */
  subject_open_tasks: number;
  subject_in_progress_tasks: number;
  subject_revision_tasks: number;
  subject_submitted_tasks: number;
  subject_completed_tasks: number;
  /** Оцінка, прив'язана до заняття (для екзамену чи заліку — результат). */
  grade_text: string | null;
  /** Предмет позначено закритим — заняття приглушуються. */
  subject_closed: boolean;
};

export type Assessment = {
  id: string;
  subject_id: string | null;
  task_id: string | null;
  class_session_id: string | null;
  title: string;
  /** numeric повертається рядком, щоб не втратити точність. */
  score: string | null;
  max_score: string | null;
  result_text: string | null;
  assessed_on: string | null;
  teacher_comment: string | null;
  source_text: string | null;
  source_url: string | null;
  needs_review: boolean;
  created_at: Date;
  updated_at: Date;
};

export type AssessmentWithSubject = Assessment & { subject_name: string | null };

export type WishList = {
  id: string;
  title: string;
  intro: string | null;
  share_token: string;
  created_at: Date;
  updated_at: Date;
};

export type WishItem = {
  id: string;
  list_id: string;
  title: string;
  url: string | null;
  image_url: string | null;
  price: string | null;
  note: string | null;
  priority: "low" | "normal" | "high" | null;
  is_hidden: boolean;
  /** Бронь «Я беру це» з публічної сторінки. Власниці не показується. */
  reserved_at: Date | null;
  reserved_by: string | null;
  created_at: Date;
  updated_at: Date;
};

export type CalEvent = {
  id: string;
  title: string;
  /** Мітка події (назва) або null. */
  tag: string | null;
  tag_id: string | null;
  date: string;
  /** «19:30:00» або null — подія на весь день. */
  time: string | null;
  place: string | null;
  /** Місце — не адреса: без посилання на карту. */
  place_no_map: boolean;
  note: string | null;
  /** Сторінка події (квитки, афіша). */
  url: string | null;
  /** Регулярна подія: дні тижня (1 — пн … 7 — нд). */
  weekdays: number[] | null;
  repeat_until: string | null;
  /** Подія на кілька днів: кінцева дата (включно) і час завершення. */
  end_date: string | null;
  end_time: string | null;
  skipped_dates: string[];
  has_poster: boolean;
  /** Змінюється, коли зображення замінюють, — для адреси картинки. */
  poster_version: string | null;
  created_at: Date;
  updated_at: Date;
};

export type CalSomeday = {
  id: string;
  title: string;
  tag_id: string | null;
  tag: string | null;
  place: string | null;
  place_no_map: boolean;
  url: string | null;
  note: string | null;
  created_at: Date;
};
export type CalListItem = {
  id: string;
  list_id: string;
  group_id: string | null;
  title: string;
  done_at: Date | null;
  /** День виконання за Києвом (РРРР-ММ-ДД). */
  done_on: string | null;
  created_at: Date;
};
export type CalListGroup = { id: string; list_id: string; title: string; created_at: Date };
export type CalList = {
  id: string;
  title: string;
  daily: boolean;
  event_id: string | null;
  created_at: Date;
  groups: CalListGroup[];
  items: CalListItem[];
};

/** Цикл: початок і кінець (null — ще триває). */
export type CalCycle = { id: string; start_date: string; end_date: string | null; note: string | null; created_at: Date };

export type CalTag = { id: string; name: string; color: string | null; uses: number };

// Фінанси (docs/FINANCE.md). Суми — у копійках.

export type FinKind = "expense" | "refund" | "income" | "transfer" | "ignored";

export type FinAccount = { id: string; name: string; source: "manual" | "mono" };

export type FinCategory = {
  id: string;
  name: string;
  kind: "expense" | "income";
  parent_id: string | null;
  /** «Їжа / Кафе» або «Їжа». */
  path: string;
  uses: number;
};

export type FinTransaction = {
  id: string;
  occurred_on: string;
  occurred_time: string | null;
  amount: number;
  kind: FinKind;
  account_id: string | null;
  account: string | null;
  description: string;
  mcc: number | null;
  category_id: string | null;
  category: string | null;
  from_partner: boolean;
  note: string | null;
  source: "mono" | "statement" | "screenshot" | "chat" | "site";
  recurring_id: string | null;
  needs_review: boolean;
  /** Повернення: витрата, за яку повернули. */
  refund_of: string | null;
  /** Витрата: скільки за неї вже повернули (сума прив'язаних повернень). */
  refunded: number;
  /** Мітка (поїздка, ремонт…), одна на операцію. */
  tag_id: string | null;
  tag: string | null;
  /** Переказ-інвестиція: in — вкладення, out — повернення вкладеного. */
  invest: "in" | "out" | null;
  /** Інвестиційна позиція (облігація), до якої належить: купівля, купон чи погашення. */
  investment_id: string | null;
  /** Віднесено вручну до місяця бюджету (РРРР-ММ) або null. */
  budget_month: string | null;
  /** Місяць початку мітки з датами (РРРР-ММ) — туди операція йде «за подіями», якщо budget_month не задано. */
  tag_month: string | null;
};

export type FinTag = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  /** Витрати мінус повернення, копійки. */
  spent: number;
  count: number;
  first_date: string | null;
  last_date: string | null;
};

export type FinRule = { id: string; pattern: string; category_id: string | null; category: string | null; kind: FinKind | null };

/** Разова запланована витрата (місяць — РРРР-ММ). */
export type FinPlanned = {
  id: string;
  title: string;
  amount: number;
  month: string;
  due_date: string | null;
  category_id: string | null;
  category: string | null;
  match: string | null;
  note: string | null;
  paid: boolean;
  tx_id: string | null;
};

/** Рядок блоку «Заплановано»: разовий план або регулярний платіж, що випадає на місяць. */
export type FinPlanItem = {
  source: "planned" | "recurring";
  /** id плану чи регулярного платежу. */
  id: string;
  title: string;
  amount: number;
  date: string | null;
  category: string | null;
  paid: boolean;
  overdue: boolean;
  /** Цей рядок можна позначити сплаченим / скасувати позначку (у регулярного — лише найближчий період чи останній сплачений). */
  toggle: boolean;
};

export type FinPlan = {
  month: string;
  items: FinPlanItem[];
  /** Ще не сплачено. */
  left: number;
  paid: number;
};

/** Ліміт місяця з підрахунком: витрачено (витрати мінус повернення) у його категоріях. */
/** Група лімітів — постійна, як мітка: назва й категорії (група категорій — разом із підкатегоріями). */
export type FinLimitGroup = {
  id: string;
  title: string;
  category_ids: string[];
  /** Назви категорій («Краса», «Одяг / Взуття»). */
  categories: string[];
  hidden: boolean;
  /** У скількох місяцях задано суму. */
  months: number;
};

/** Група лімітів у конкретному місяці. */
export type FinLimit = FinLimitGroup & {
  month: string;
  /** Сума на цей місяць; null — не задано (тоді лише «витрачено»). */
  amount: number | null;
  spent: number;
  /** Попередній місяць — підказки для нової суми. */
  prev_amount: number | null;
  prev_spent: number;
};

export type FinRecurring = {
  id: string;
  title: string;
  amount: number;
  category_id: string | null;
  category: string | null;
  every_months: number;
  next_date: string;
  installments_left: number | null;
  match: string | null;
  note: string | null;
  active: boolean;
};
