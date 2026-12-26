import { z } from "zod";
import {
  createAssessment,
  deleteAssessment,
  findSimilarAssessments,
  getAssessment,
  listAssessments,
  updateAssessment,
} from "./data/assessments";
import { createClass, deleteClass, findDuplicateClasses, getClass, listClasses, updateClass } from "./data/classes";
import { getDashboard } from "./data/dashboard";
import {
  createItem,
  deleteItem,
  getList,
  listItems,
  regenerateToken,
  updateItem,
  updateList,
} from "./data/wishlist";
import { withPreviewImage } from "./link-preview";
import { getShareToken, regenerateShareToken } from "./data/share";
import {
  createEvent,
  deleteCycle,
  deleteEvent,
  deleteTag,
  listTags,
  renameTag,
  endCycle,
  listCycles,
  startCycle,
  updateCycle,
  getEvent,
  listEvents,
  removePoster,
  setPoster,
  skipOccurrence,
  unskipOccurrence,
  updateEvent,
  addSomeday,
  deleteSomeday,
  listSomeday,
  scheduleSomeday,
  updateSomeday,
} from "./data/calendar";
import * as lists from "./data/lists";
import { buildAgenda } from "./calendar";
import { addChannel, getChannel, listChannels, refreshChannel, removeChannel } from "./data/news";
import { channelUsername } from "./telegram";
import { downloadImage, readPage } from "./page-info";
import { todayKyiv } from "./dates";
import { runFinCommand } from "./hub-finance";
import type { WishItem } from "./types";

/** Бажання без броней «Я беру це»: що саме обрали — сюрприз для власниці. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function ownerView({ reserved_at: _at, reserved_by: _by, ...item }: WishItem) {
  return item;
}
import {
  createSemester,
  getCurrentSemester,
  getSemester,
  listSemesters,
  updateSemester,
} from "./data/semesters";
import {
  createSubject,
  deleteSubject,
  findSimilarSubjects,
  getSubject,
  listSubjects,
  updateSubject,
} from "./data/subjects";
import {
  createTask,
  deleteTask,
  findSimilarTasks,
  getTask,
  listTasks,
  updateTask,
  type DueFilter,
} from "./data/tasks";
import {
  assessmentInput,
  assessmentPatch,
  CLASS_KINDS,
  classSessionInput,
  classSessionPatch,
  semesterInput,
  wishItemInput,
  wishItemPatch,
  wishListPatch,
  semesterPatch,
  subjectInput,
  subjectPatch,
  TASK_STATUSES,
  taskInput,
  taskPatch,
  type ClassKind,
  type TaskStatus,
  calCycleInput,
  calCyclePatch,
  calEventInput,
  calEventPatch,
  calSomedayInput,
  calSomedayPatch,
  calTodoInput,
  calListAdd,
  calListInput,
  calListPatch,
} from "./schemas";

// Команди, якими AI читає й змінює дані Study Hub.
// Викликаються з CLI (scripts/hub.ts) локально або через POST /api/hub.

const HELP = `Study Hub CLI. Використання: npm run hub -- <команда> [аргументи]

  summary                                 Зведення стану навчання (як на Dashboard)

  semester list | current | get <id>
  semester create '<json>'                Поля: name, starts_on, ends_on, session_starts_on, session_ends_on, is_current, notes
  semester update <id> '<json>'

  subject list [--semester <id>]
  subject find "<назва>"                  Пошук схожих (перед створенням!)
  subject get <id>                        Предмет + його завдання, заняття й оцінки
  subject create '<json>' [--force]       Поля: name, code, semester_id, teacher_name, teacher_contacts,
                                          control_form (exam|credit|diff_credit|other), grading_rules,
                                          admission_requirements, notes, is_closed (true — залік/екзамен
                                          складено, предмет приглушується в розкладі)
  subject update <id> '<json>'            Лише передані поля; null очищає поле
  subject delete <id>

  task list [--subject <id>] [--status a,b] [--due overdue|week|upcoming|none] [--open] [--q "<текст>"]
  task find "<назва>" [--subject <id>]   Пошук схожих (перед створенням!)
  task get <id>
  task create '<json>' [--force]          Поля: title, subject_id, description, due_date (YYYY-MM-DD), due_time (HH:MM),
                                          status (${TASK_STATUSES.join("|")}),
                                          priority (low|normal|high), submission_info, result,
                                          checklist [{text, done}], source_text, source_url, needs_review
  task update <id> '<json>'
  task delete <id>

  class list [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--subject <id>] [--kind a,b] [--active]
  class get <id>
  class create '<json>' [--force]         Заняття на конкретну дату. Поля: date (YYYY-MM-DD, обов'язково), subject_id,
                                          starts_at (HH:MM), ends_at (HH:MM), kind (${CLASS_KINDS.join("|")}),
                                          teacher_name, location, status (scheduled|cancelled), notes,
                                          source_text, source_url, needs_review
  class import '<json-масив>' [--force]   Кілька занять за раз; дублікати (предмет + дата + час) пропускає
  class update <id> '<json>'              Перенесення — змінити date/starts_at; скасування — status: cancelled
  class delete <id>

  grade list [--subject <id>]             Журнал оцінювання
  grade find "<назва>" [--subject <id>]
  grade get <id>
  grade create '<json>' [--force]         Поля: title (що оцінювали), subject_id, task_id, class_session_id,
                                          score, max_score (числа; невідоме не заповнювати), result_text
                                          («зараховано»), assessed_on (YYYY-MM-DD), teacher_comment,
                                          source_text, source_url, needs_review
  grade update <id> '<json>'
  grade delete <id>

  wish show                               Вішліст: назва, вступ, публічне посилання (/w/<ключ>), усі бажання
  wish add '<json>'                       Поля: title, url, price (текстом, «≈ 1500 грн»), note,
                                          priority (low|normal|high), is_hidden, image_url.
                                          Без image_url картинку-прев'ю шукає сам за url
  wish update <id> '<json>'               Новий url — нова картинка; "image_url": null — без картинки
  wish delete <id>
  wish list-update '<json>'               Назва й вступ списку: title, intro
  wish new-link                           Новий ключ посилання — старе перестане працювати

  share show                              Публічне посилання на розклад (/s/<ключ>): без пароля, лише перегляд,
                                          без оцінок і нотаток
  share new-link                          Новий ключ — старе посилання перестане працювати

  cal show                                Календар як на сторінці: today, tomorrow, week (до неділі), later, past
  cal list                                Усі події (з id)
  cal add '<json>'                        Поля: title, date (РРРР-ММ-ДД), time ("19:30"; без часу — весь день),
                                          place, place_no_map (true — місце не адреса, без посилання на мапу), note, url (сторінка події),
                                          tag (мітка: «Подія», «Ідея», ім'я…; "tag": null — прибрати),
                                          weekdays ([1..7], 1 — пн; регулярна подія, date — з якого дня),
                                          repeat_until (до якої дати; без — безстроково),
                                          end_date, end_time (подія на кілька днів: до якої дати включно й до котрої)
  cal update <id> '<json>'
  cal tags                                Мітки з кількістю подій
  cal tag-rename <стара> <нова>           Перейменувати (якщо нова вже є — мітки зливаються)
  cal tag-delete <назва>                  Прибрати мітку (події лишаються без мітки)
  cal delete <id>                         Регулярну — разом з усіма повтореннями
  cal skip <id> <РРРР-ММ-ДД>              Пропустити одне повторення регулярної події
  cal unskip <id> <РРРР-ММ-ДД>
  cal poster <id> -                       Зображення (обкладинка, фото): у stdin — data:image/jpeg;base64,… (до 3 МБ)
  cal poster-remove <id>
  cal link <url>                          Прочитати сторінку події (через сайт): title, description, image,
                                          events (з JSON-LD: name, startDate, endDate, place, address, price)
  cal poster-url <id> <url зображення>    Завантажити зображення за адресою (велике — зменшується)
  someday list | someday add '<json>' | someday update <id> '<json>' | someday delete <id>
  someday schedule <id> '{"date":"2026-12-20","time":"19:00"}'   (стає подією, зі списку «Колись» зникає)
  todo list | todo add "<текст>" | todo done <id> | todo undo <id> | todo delete <id>   (= щоденний список «Справи»)
  list all                                   Списки: назва, прогрес, прив'язана подія.
  list show <id|назва>                       Список із групами й пунктами (id пунктів — для done/undo).
  list create '{"title": "Мадейра", "event_id": "<id події>", "items": ["..."], "groups": [{"title": "Одяг", "items": ["..."]}]}'
  list add <id|назва> '{"group": "Одяг", "items": ["купальник", "капелюх"]}'   (групу створить, якщо нема; без group — без групи)
  list update <id|назва> '{"title": "...", "event_id": "<id>" | null}' | list copy <id|назва> ['{"title": "..."}']
  list done <id пункту>… | list undo <id>… | list item-rename <id> "<текст>" | list item-delete <id>
  list group-rename <id групи> "<назва>" | list group-delete <id групи> (разом з пунктами) | list clear <id|назва> | list delete <id|назва>

  news list                               Новини: канали з кількістю непрочитаних (для власниці)
  news add <t.me/назва | @назва>          Додати публічний Telegram-канал (потрібна вебверсія t.me/s/…)
  news remove <назва> | news refresh <назва>
  news link                               Секретне посилання для читання (/n/<ключ>)

  cycle list                              Цикл (місячні): усі записи, новіші вище
  cycle start [РРРР-ММ-ДД]                Початок (без дати — сьогодні)
  cycle end [РРРР-ММ-ДД]                  Кінець останнього незакритого (без дати — сьогодні)
  cycle add '<json>'                      Минулий цикл: start_date, end_date, note
  cycle update <id> '<json>' | cycle delete <id>

  fin help                                Фінанси: усі команди (операції, категорії, правила, регулярні платежі)

  '<json>' можна замінити на "-" і передати JSON через stdin.
  create без --force відмовляє, якщо знайдено схожий запис (код виходу 2).`;

/** Пункти щоденного списку, як на сторінці: невиконані й виконані сьогодні. */
async function dailyItems(id: string) {
  const today = todayKyiv();
  return ((await lists.getList(id))?.items ?? []).filter((i) => !i.done_on || i.done_on === today);
}

/** Список для CLI: пункти по групах. */
function listView(l: Awaited<ReturnType<typeof lists.listLists>>[number]) {
  const item = (i: (typeof l.items)[number]) => ({ id: i.id, title: i.title, done: Boolean(i.done_at) });
  return {
    id: l.id,
    title: l.title,
    daily: l.daily,
    event_id: l.event_id,
    done: l.items.filter((i) => i.done_at).length,
    total: l.items.length,
    items: l.items.filter((i) => !i.group_id).map(item),
    groups: l.groups.map((g) => ({ id: g.id, title: g.title, items: l.items.filter((i) => i.group_id === g.id).map(item) })),
  };
}

export class HubError extends Error {
  constructor(
    message: string,
    public code = 1,
    public details?: unknown,
  ) {
    super(message);
  }
}

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

export function readJson(arg: string | undefined, stdin: string | undefined): unknown {
  if (arg === undefined) throw new HubError("Очікувався JSON-аргумент");
  if (arg === "-" && stdin === undefined) throw new HubError("Очікувався JSON у stdin");
  const text = arg === "-" ? stdin! : arg;
  try {
    return JSON.parse(text);
  } catch {
    throw new HubError("Некоректний JSON");
  }
}

export function validate<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new HubError("Помилка валідації", 1, z.treeifyError(result.error));
  }
  return result.data;
}

export function need(value: string | undefined, what: string): string {
  if (!value) throw new HubError(`Не вказано ${what}`);
  return value;
}

export function flag(flags: Record<string, string | true>, key: string): string | undefined {
  const v = flags[key];
  return typeof v === "string" ? v : undefined;
}

/** Старий формат події: {"owner": "other", "person": "Андрій"} → мітка «Андрій». */
function legacyTag(input: unknown): unknown {
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const { owner, person, ...rest } = input as Record<string, unknown>;
    void owner;
    if (typeof person === "string" && person.trim() && !("tag" in rest)) return { ...rest, tag: person };
    return rest;
  }
  return input;
}

export function validDate(value: string | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HubError("Дата має бути у форматі РРРР-ММ-ДД");
  return value;
}

export function orNotFound<T>(row: T | null, what: string): T {
  if (!row) throw new HubError(`${what} не знайдено`, 3);
  return row;
}

// Поріг схожості, від якого create вважає запис можливим дублікатом.
const DUPLICATE_SCORE = 0.5;

/** Виконує команду. stdin — вміст для аргументу «-». */
export async function runHubCommand(argv: string[], stdin?: string): Promise<unknown> {
  const { positional, flags } = parseArgs(argv);
  const [entity, action, a1, a2] = positional;

  switch (entity) {
    case undefined:
    case "help":
      return HELP;

    case "summary":
      return getDashboard();

    case "semester":
      switch (action) {
        case "list":
          return listSemesters();
        case "current":
          return getCurrentSemester();
        case "get":
          return orNotFound(await getSemester(need(a1, "id")), "Семестр");
        case "create":
          return createSemester(validate(semesterInput, readJson(a1, stdin)));
        case "update":
          return orNotFound(await updateSemester(need(a1, "id"), validate(semesterPatch, readJson(a2, stdin))), "Семестр");
      }
      break;

    case "subject":
      switch (action) {
        case "list":
          return listSubjects(flag(flags, "semester"));
        case "find":
          return findSimilarSubjects(need(a1, "назву"));
        case "get": {
          const subject = orNotFound(await getSubject(need(a1, "id")), "Предмет");
          const [tasks, classes, grades] = await Promise.all([
            listTasks({ subjectId: subject.id }),
            listClasses({ subjectId: subject.id }),
            listAssessments({ subjectId: subject.id }),
          ]);
          return { ...subject, tasks, classes, grades };
        }
        case "create": {
          const input = validate(subjectInput, readJson(a1, stdin));
          if (!flags.force) {
            const similar = (await findSimilarSubjects(input.name)).filter((s) => s.score >= DUPLICATE_SCORE);
            if (similar.length) {
              throw new HubError("Знайдено схожі предмети. Оновіть наявний або повторіть з --force.", 2, similar);
            }
          }
          return createSubject(input);
        }
        case "update":
          return orNotFound(await updateSubject(need(a1, "id"), validate(subjectPatch, readJson(a2, stdin))), "Предмет");
        case "delete":
          await deleteSubject(need(a1, "id"));
          return { deleted: a1 };
      }
      break;

    case "task":
      switch (action) {
        case "list": {
          const statuses = flag(flags, "status")?.split(",") as TaskStatus[] | undefined;
          if (statuses?.some((s) => !TASK_STATUSES.includes(s))) {
            throw new HubError(`Невідомий статус. Допустимі: ${TASK_STATUSES.join(", ")}`);
          }
          return listTasks({
            subjectId: flag(flags, "subject"),
            statuses,
            due: flag(flags, "due") as DueFilter | undefined,
            openOnly: flags.open === true,
            q: flag(flags, "q"),
          });
        }
        case "find":
          return findSimilarTasks(need(a1, "назву"), flag(flags, "subject"));
        case "get":
          return orNotFound(await getTask(need(a1, "id")), "Завдання");
        case "create": {
          const input = validate(taskInput, readJson(a1, stdin));
          if (!flags.force) {
            const similar = (await findSimilarTasks(input.title, input.subject_id)).filter(
              (t) => t.score >= DUPLICATE_SCORE,
            );
            if (similar.length) {
              throw new HubError("Знайдено схожі завдання. Оновіть наявне або повторіть з --force.", 2, similar);
            }
          }
          return createTask(input);
        }
        case "update":
          return orNotFound(await updateTask(need(a1, "id"), validate(taskPatch, readJson(a2, stdin))), "Завдання");
        case "delete":
          await deleteTask(need(a1, "id"));
          return { deleted: a1 };
      }
      break;

    case "class":
      switch (action) {
        case "list": {
          const kinds = flag(flags, "kind")?.split(",") as ClassKind[] | undefined;
          if (kinds?.some((k) => !CLASS_KINDS.includes(k))) {
            throw new HubError(`Невідомий вид заняття. Допустимі: ${CLASS_KINDS.join(", ")}`);
          }
          return listClasses({
            subjectId: flag(flags, "subject"),
            from: flag(flags, "from"),
            to: flag(flags, "to"),
            kinds,
            activeOnly: flags.active === true,
          });
        }
        case "get":
          return orNotFound(await getClass(need(a1, "id")), "Заняття");
        case "create": {
          const input = validate(classSessionInput, readJson(a1, stdin));
          if (!flags.force) {
            const duplicates = await findDuplicateClasses(input);
            if (duplicates.length) {
              throw new HubError("Таке заняття вже є. Оновіть наявне або повторіть з --force.", 2, duplicates);
            }
          }
          return createClass(input);
        }
        case "import": {
          const items = readJson(a1, stdin);
          if (!Array.isArray(items)) throw new HubError("Очікувався JSON-масив занять");
          // Спершу перевіряємо все, щоб помилка в одному записі не лишила імпорт напівзробленим.
          const inputs = items.map((item, i) => {
            const result = classSessionInput.safeParse(item);
            if (!result.success) {
              throw new HubError(`Помилка валідації в записі #${i}`, 1, z.treeifyError(result.error));
            }
            return result.data;
          });
          const created = [];
          const skipped = [];
          for (const input of inputs) {
            if (!flags.force && (await findDuplicateClasses(input)).length) {
              skipped.push(input);
              continue;
            }
            created.push(await createClass(input));
          }
          return { created: created.length, skipped: skipped.length, skippedItems: skipped, items: created };
        }
        case "update":
          return orNotFound(await updateClass(need(a1, "id"), validate(classSessionPatch, readJson(a2, stdin))), "Заняття");
        case "delete":
          await deleteClass(need(a1, "id"));
          return { deleted: a1 };
      }
      break;

    case "cal": {
      switch (action) {
        case "show": {
          const today = todayKyiv();
          const agenda = buildAgenda(await listEvents(), today);
          const day = (d: { date: string; items: { event: Record<string, unknown>; date: string }[] }) => ({
            date: d.date,
            events: d.items.map(({ event: e }) => ({
              id: e.id,
              time: typeof e.time === "string" ? e.time.slice(0, 5) : null,
              title: e.title,
              tag: e.tag,
              place: e.place,
              note: e.note,
              weekdays: e.weekdays,
              has_poster: e.has_poster,
            })),
          });
          return {
            today: day(agenda.today),
            tomorrow: day(agenda.tomorrow),
            week: agenda.week.map(day),
            later: agenda.later.map(day),
            past: agenda.past.map(day),
            todos: await dailyItems(await lists.dailyListId()),
          };
        }
        case "list":
          return listEvents();
        case "get":
          return orNotFound(await getEvent(need(a1, "id")), "Подію");
        case "add": {
          const input = validate(calEventInput, legacyTag(readJson(a1, stdin)));
          return createEvent(input);
        }
        case "tags":
          return listTags();
        case "tag-rename":
          return orNotFound(await renameTag(need(a1, "стару мітку"), need(a2, "нову назву")), "Мітку");
        case "tag-delete":
          return { deleted: await deleteTag(need(a1, "мітку")) };
        case "update":
          return orNotFound(await updateEvent(need(a1, "id"), validate(calEventPatch, legacyTag(readJson(a2, stdin)))), "Подію");
        case "delete":
          await deleteEvent(need(a1, "id"));
          return { deleted: a1 };
        case "skip":
          return orNotFound(await skipOccurrence(need(a1, "id"), validDate(a2)), "Подію");
        case "unskip":
          return orNotFound(await unskipOccurrence(need(a1, "id"), validDate(a2)), "Подію");
        case "poster": {
          const id = need(a1, "id");
          orNotFound(await getEvent(id), "Подію");
          const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec((a2 === "-" ? stdin : a2)?.trim() ?? "");
          if (!m) throw new HubError("Очікувалось data:image/…;base64,… (JPEG, PNG, WebP чи GIF)");
          const data = Buffer.from(m[2], "base64");
          if (data.length > 3 * 1024 * 1024) throw new HubError("Картинка завелика — до 3 МБ");
          await setPoster(id, m[1], data);
          return { poster: "ok", bytes: data.length };
        }
        case "link":
          // Сторінка події: назва, опис, зображення, дата/час/місце з JSON-LD — щоб створити подію за посиланням.
          return readPage(validate(z.url({ protocol: /^https?$/ }), need(a1, "посилання"))).catch((err: Error) => {
            throw new HubError(`Не вдалося прочитати сторінку: ${err.message}`);
          });
        case "poster-url": {
          const id = need(a1, "id");
          orNotFound(await getEvent(id), "Подію");
          const image = await downloadImage(validate(z.url({ protocol: /^https?$/ }), need(a2, "адресу зображення"))).catch((err: Error) => {
            throw new HubError(`Не вдалося завантажити зображення: ${err.message}`);
          });
          await setPoster(id, image.mime, image.data);
          return { poster: "ok", mime: image.mime, bytes: image.data.length };
        }
        case "poster-remove":
          await removePoster(need(a1, "id"));
          return { poster: "removed" };
      }
      break;
    }

    case "news": {
      const name = () => {
        const u = channelUsername(need(a1, "канал"));
        if (!u) throw new HubError("Очікувалось посилання t.me/назва або @назва");
        return u;
      };
      switch (action) {
        case "list":
          return (await listChannels("owner")).map(({ username, title, unread, last_date, last_error }) => ({ username, title, unread, last_date, last_error }));
        case "add":
          return addChannel(name()).catch((err: Error) => {
            throw new HubError(err.message);
          });
        case "remove": {
          const ch = orNotFound(await getChannel(name()), "Канал");
          await removeChannel(ch.id);
          return { removed: ch.username };
        }
        case "refresh": {
          const ch = orNotFound(await getChannel(name()), "Канал");
          await refreshChannel(ch);
          return getChannel(ch.username);
        }
        case "link": {
          const token = orNotFound(await getShareToken("news"), "Посилання (застосуйте міграцію 013)");
          return { public_path: `/n/${token}` };
        }
      }
      break;
    }

    case "fin":
      return runFinCommand(positional.slice(1), flags, stdin);

    case "cycle":
      switch (action) {
        case "list":
          return listCycles();
        case "start":
          return startCycle(a1 ? validDate(a1) : todayKyiv());
        case "end":
          return orNotFound(await endCycle(a1 ? validDate(a1) : todayKyiv()), "Незакритий цикл");
        case "add": {
          const c = validate(calCycleInput, readJson(a1, stdin));
          const row = await startCycle(c.start_date, c.note ?? null);
          return c.end_date ? endCycle(c.end_date, row.id) : row;
        }
        case "update":
          return orNotFound(await updateCycle(need(a1, "id"), validate(calCyclePatch, readJson(a2, stdin))), "Цикл");
        case "delete":
          await deleteCycle(need(a1, "id"));
          return { deleted: a1 };
      }
      break;

    case "someday":
      switch (action) {
        case "list":
          return listSomeday();
        case "add":
          return addSomeday(validate(calSomedayInput, legacyTag(readJson(a1, stdin))));
        case "update":
          return orNotFound(await updateSomeday(need(a1, "id"), validate(calSomedayPatch, legacyTag(readJson(a2, stdin)))), "Запис «Колись»");
        case "delete":
          await deleteSomeday(need(a1, "id"));
          return { deleted: a1 };
        case "schedule": {
          const when = validate(calEventPatch.required({ date: true }), legacyTag(readJson(a2, stdin)));
          return orNotFound(await scheduleSomeday(need(a1, "id"), when), "Запис «Колись»");
        }
      }
      break;

    // Справи — це щоденний список «Справи» (див. list).
    case "todo": {
      const daily = await lists.dailyListId();
      switch (action) {
        case "list":
          return dailyItems(daily);
        case "add":
          return lists.addItem(daily, validate(calTodoInput, { title: need(a1, "текст справи") }).title);
        case "done":
          return orNotFound(await lists.setItemDone(need(a1, "id"), true), "Справу");
        case "undo":
          return orNotFound(await lists.setItemDone(need(a1, "id"), false), "Справу");
        case "delete":
          await lists.deleteItem(need(a1, "id"));
          return { deleted: a1 };
      }
      break;
    }

    case "list": {
      const list = async (ref: string | undefined) => orNotFound(await lists.findList(need(ref, "id або назву списку")), "Список");
      switch (action) {
        case "all":
          return (await lists.listLists()).map((l) => ({
            id: l.id,
            title: l.title,
            daily: l.daily,
            event_id: l.event_id,
            groups: l.groups.map((g) => g.title),
            done: l.items.filter((i) => i.done_at).length,
            total: l.items.length,
          }));
        case "show":
          return listView(await list(a1));
        case "create":
          return listView(await lists.createList(validate(calListInput, readJson(a1, stdin))));
        case "update":
          return listView(orNotFound(await lists.updateList((await list(a1)).id, validate(calListPatch, readJson(a2, stdin))), "Список"));
        case "delete": {
          const l = await list(a1);
          if (!(await lists.deleteList(l.id))) throw new HubError("Щоденний список «Справи» не видаляється", 1);
          return { deleted: l.id, title: l.title };
        }
        case "copy": {
          const l = await list(a1);
          const title = a2 ? validate(calListPatch, readJson(a2, stdin)).title : undefined;
          return listView((await lists.copyList(l.id, title))!);
        }
        case "add": {
          const l = await list(a1);
          const input = validate(calListAdd, readJson(a2, stdin));
          const group = input.group ? await lists.ensureGroup(l.id, input.group) : null;
          for (const title of input.items) await lists.addItem(l.id, title, group?.id ?? null);
          return listView((await lists.getList(l.id))!);
        }
        case "done":
        case "undo": {
          const ids = positional.slice(2);
          if (!ids.length) need(undefined, "id пункту");
          const done = [];
          for (const id of ids) done.push(orNotFound(await lists.setItemDone(id, action === "done"), "Пункт"));
          return done;
        }
        case "item-rename":
          return orNotFound(await lists.renameItem(need(a1, "id пункту"), validate(calTodoInput, { title: need(a2, "новий текст") }).title), "Пункт");
        case "item-delete":
          await lists.deleteItem(need(a1, "id пункту"));
          return { deleted: a1 };
        case "group-rename":
          return orNotFound(await lists.renameGroup(need(a1, "id групи"), validate(calTodoInput, { title: need(a2, "нову назву") }).title), "Групу");
        case "group-delete":
          await lists.deleteGroup(need(a1, "id групи"));
          return { deleted: a1 };
        case "clear":
          return { removed: await lists.clearDone((await list(a1)).id) };
      }
      break;
    }

    case "share":
      switch (action) {
        case "show": {
          const token = orNotFound(await getShareToken("schedule"), "Посилання (застосуйте міграцію 007)");
          return { public_path: `/s/${token}` };
        }
        case "new-link":
          return { public_path: `/s/${await regenerateShareToken("schedule")}` };
      }
      break;

    case "wish": {
      const list = orNotFound(await getList(), "Вішліст");
      switch (action) {
        case "show":
          return { ...list, public_path: `/w/${list.share_token}`, items: (await listItems(list.id, { includeHidden: true })).map(ownerView) };
        case "add":
          return ownerView(await createItem(list.id, await withPreviewImage(validate(wishItemInput, readJson(a1, stdin)))));
        case "update":
          return ownerView(orNotFound(await updateItem(need(a1, "id"), await withPreviewImage(validate(wishItemPatch, readJson(a2, stdin)))), "Бажання"));
        case "delete":
          await deleteItem(need(a1, "id"));
          return { deleted: a1 };
        case "list-update":
          return updateList(list.id, validate(wishListPatch, readJson(a1, stdin)));
        case "new-link": {
          const updated = orNotFound(await regenerateToken(list.id), "Вішліст");
          return { public_path: `/w/${updated.share_token}` };
        }
      }
      break;
    }

    case "grade":
      switch (action) {
        case "list":
          return listAssessments({ subjectId: flag(flags, "subject") });
        case "find":
          return findSimilarAssessments(need(a1, "назву"), flag(flags, "subject"));
        case "get":
          return orNotFound(await getAssessment(need(a1, "id")), "Оцінку");
        case "create": {
          const input = validate(assessmentInput, readJson(a1, stdin));
          if (!flags.force) {
            const similar = (await findSimilarAssessments(input.title, input.subject_id)).filter(
              (a) => a.score_similarity >= DUPLICATE_SCORE,
            );
            if (similar.length) {
              throw new HubError("Знайдено схожі оцінки. Оновіть наявну або повторіть з --force.", 2, similar);
            }
          }
          return createAssessment(input);
        }
        case "update":
          return orNotFound(await updateAssessment(need(a1, "id"), validate(assessmentPatch, readJson(a2, stdin))), "Оцінку");
        case "delete":
          await deleteAssessment(need(a1, "id"));
          return { deleted: a1 };
      }
      break;
  }

  throw new HubError(`Невідома команда: ${positional.join(" ")}\n\n${HELP}`);
}

