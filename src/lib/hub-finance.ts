import {
  applyRules,
  categorize,
  createCategory,
  createLimitGroup,
  createPlanned,
  deleteLimitGroup,
  limitTransactions,
  listLimitGroups,
  listLimits,
  setLimitAmount,
  updateLimitGroup,
  createRecurring,
  deletePlanned,
  getPlan,
  getPlanned,
  listPlanned,
  markPlannedPaid,
  updatePlanned,
  createTag,
  createTransaction,
  deleteCategory,
  deleteRecurring,
  deleteRule,
  deleteTag,
  deleteTransaction,
  FinRefError,
  findDuplicateTransactions,
  getMonthSummary,
  getRecurring,
  getTag,
  getTransaction,
  createInvestment,
  deleteInvestment,
  investSummary,
  linkInvestment,
  listInvestments,
  updateInvestment,
  listAccounts,
  listCategories,
  listRecurring,
  listRules,
  listTags,
  listTransactions,
  markRecurringPaid,
  undoRecurringPaid,
  mergeCategory,
  moveCategory,
  renameCategory,
  resolveCategory,
  saveRule,
  suggestRefundLinks,
  tagBreakdown,
  tagCandidates,
  tagTransactions,
  updateRecurring,
  updateTag,
  updateTransaction,
} from "./data/finance";
import { todayKyiv } from "./dates";
import { monoAccounts, monoConnect, monoSetWebhook, monoSync } from "./mono";
import { flag, HubError, need, orNotFound, readJson, validate } from "./hub";
import { FIN_KINDS, finCategoryInput, finLimitAmount, finLimitGroupInput, finLimitGroupPatch, finPlannedInput, finPlannedPatch, finRecurringInput, finRecurringPatch, finRuleInput, finTagInput, finTagPatch, finTxInput, finTxPatch } from "./schemas";
import type { FinKind } from "./types";

// Команди фінансів: npm run hub -- fin <команда>. Суми у відповідях — у гривнях.

const HELP = `Фінанси. Використання: npm run hub -- fin <команда>
Суми — у гривнях (123.45); у базі — копійки. Дати — РРРР-ММ-ДД за київським часом.

  summary [РРРР-ММ] [--card]              Огляд місяця «за подіями» (квитки на березневу поїздку — у березні: місяць
                                          мітки з датами або budget_month операції); --card — за датою списання
  accounts                                Рахунки (Mono Чорна, Mono Біла, ПриватБанк, Готівка…)

  tx list [--month РРРР-ММ] [--category <категорія>] [--kind ${FIN_KINDS.join("|")}]
          [--q "<текст>"] [--tag "<мітка>"] [--uncategorized] [--review] [--limit N]
  tx add '<json>' [--force]               Поля: date, time ("19:30"), amount (гривні), kind (${FIN_KINDS.join("|")}),
                                          account (назва рахунку), description (як у банку), category («Група / Під»
                                          або назва; без неї — правила, інакше «Нерозібране»), from_partner (дохід від
                                          чоловіка), note, source (statement|screenshot|chat|site|mono), needs_review
                                          Без --force відмовляє, якщо є та сама дата + сума + схожий опис (код 2).
  tx import -                             Масив операцій (у stdin) за раз: додає нові, пропускає вже наявні.
                                          Однакові в пакеті (дві однакові кави) додаються стільки разів, скільки їх
                                          у пакеті, тож повторний імпорт тієї самої виписки нічого не дублює.
                                          Виписка Привату (.xlsx): python3 -I scripts/privat-xlsx.py файл.xlsx
  tx get <id> | tx update <id> '<json>' | tx delete <id>
                                          «За подіями» в інший місяць: tx update <id> '{"budget_month": "2027-03"}'
                                          ("" — як за міткою чи датою). tx list --month за датою списання; --events — як на огляді
                                          Повернення за конкретну витрату: '{"refund_of": "<id витрати>"}' — бере її категорію
                                          Мітка: '{"tag": "✈️ Мадейра"}' (нова назва — створиться), '{"tag": null}' — зняти
  refunds link [--redo]                   Прив'язати ще не прив'язані повернення до витрат (здогадка, позначає «перевірити»);
                                          --redo — переглянути й ще неперевірені здогадки. Витрата — не пізніша за повернення.
  categorize <id> <категорія> [--rule "<шаблон>"]   Поставити категорію; --rule — запам'ятати для схожих описів

  category list
  category add '{"name": "Кафе", "parent": "Їжа", "kind": "expense|income"}'   Групу без parent; група створюється сама
  category rename <id> "<нова назва>"     Якщо поруч є така сама — категорії зливаються
  category move <id> "<група>" | null     Перенести в іншу групу або зробити групою
  category merge <id> <id куди>
  category delete <id>                    Операції стають «Нерозібраними»

  invest [РРРР-ММ]                        Інвестиції: зараз вкладено, купони, позиції й операції.
  invest list | invest add '{"name": "ОВДП UA4000237416", "isin": "UA4000237416"}' | invest update <id> '<json>'
  invest delete <id> | invest link <id позиції|null> <id операції>…   Позиція (облігація): купівля, купони, погашення.
                                          Погашена — коли є повернення вкладеного; тоді видно, скільки заробила.
                                          Операції з ISIN в описі прив'язуються самі.
                                          Вкладення/повернення — переказ: tx update <id> '{"invest": "in" | "out" | null}'.
                                          Купон чи відсотки — дохід у категорії «Відсотки й купони».
                                          Купівля й погашення облігацій з виписок позначаються самі.

  Мітки — поверх категорій зшивають витрати однієї поїздки чи проєкту; одна мітка на операцію.
  tag list                                Усі мітки: дати, скільки витрачено (повернення віднімаються), операцій
  tag show <id|назва>                     Мітка, розбивка за категоріями, операції і кандидати за її дні
  tag add '{"name": "✈️ Мадейра", "start_date": "2027-03-03", "end_date": "2027-03-10"}'   Дати — за бажанням
  tag update <id|назва> '<json>'          Назва іншої мітки — мітки зливаються
  tag delete <id|назва>                   Операції лишаються, без мітки
  tag mark <id|назва> [<id операції>…]    Позначити операції; без id — усі витрати й повернення за дні мітки,
                                          у яких ще немає мітки

  rule list
  rule add '{"pattern": "сільпо", "category": "Їжа / Продукти"}'   Опис містить pattern → категорія
  rule add '{"pattern": "моя карта visa signature", "kind": "transfer"}'   … або тип (переказ між своїми тощо)
  rule delete <id> | rule apply           apply — розкласти «Нерозібране» за правилами

  limit [РРРР-ММ] [--card]                Ліміти місяця (типово поточний): усі групи; amount (null — не задано), spent
                                          (витрати мінус повернення, «за подіями»; --card — за датою списання), prev_* — минулий місяць
  limit set <група> <РРРР-ММ> <сума>      Сума групи на цей місяць (0 — прибрати); інші місяці не змінюються
  limit show <група> [РРРР-ММ]            Операції, з яких склалося spent
  limit groups                            Групи лімітів (постійні, як мітки)
  limit group add '{"title": "Одяг і косметика", "categories": ["Здоров'я і краса / Косметика", "Одяг і взуття"]}'
                                          Категорія — лише в одній групі; група категорій — разом із підкатегоріями
  limit group update <група> '{"title": …, "categories": […], "hidden": true}' | limit group delete <група>
                                          Зміна складу перераховує й минулі місяці
  plan [РРРР-ММ]                          «Заплановано» на місяць (типово поточний): разові пункти й регулярні
                                          платежі, що на нього випадають; left — ще не сплачено, paid — сплачено
  plan list [РРРР-ММ] | plan get <id>     Лише разові пункти
  plan add '{"title": "Оренда в Дніпрі", "amount": 3000, "month": "2027-01"}'
                                          Поля: title, amount, month (РРРР-ММ) або due_date (РРРР-ММ-ДД), category,
                                          match (текст в описі банку — витрата сама позначить пункт сплаченим), note
  plan update <id> '<json>' | plan delete <id>
  plan paid <id> [<id операції>]          Позначити сплаченим | plan unpaid <id> — повернути в заплановане

  recurring list | recurring get <id>
  recurring add '<json>'                  Поля: title, amount, category, every_months (1 — щомісяця, 12 — щороку),
                                          next_date, installments_left (розстрочка), match (текст в описі банку,
                                          за яким операція сама позначає платіж сплаченим), note, active
  recurring update <id> '<json>' | recurring delete <id>
  recurring paid <id> [<id операції>]     Позначити сплаченим: наступна дата зсувається
  recurring unpaid <id>                   Скасувати останню позначку «сплачено»

  Monobank (потрібен MONO_TOKEN у змінних середовища сайту):
  mono accounts                           Картки в банку і до яких рахунків сайту прив'язані (без номерів карток)
  mono connect                            Прив'язати гривневі Чорну й Білу: black → «Mono Чорна», white → «Mono Біла»
                                          (валютні, «Зроблено в Україні», ФОП — не ведемо)
  mono webhook <адреса сайту>             Банк надсилатиме кожну нову операцію на сайт одразу
  mono sync <рахунок> [--from РРРР-ММ-ДД] Підтягнути виписку (до 31 дня за раз; між запитами — хвилина).
                                          Операції, внесені раніше зі скрінів, не дублюються, а отримують id банку.
                                          next_from у відповіді — з якої дати продовжити наступним запитом.`;

/** Копійки → гривні в усьому, що повертаємо (поля сум). */
const MONEY_KEYS = new Set(["refunded", "invested", "returned", "income_month", "current", "closed_profit", "amount", "total", "prev", "spent", "income", "income_partner", "prev_spent", "prev_amount", "avg_per_day", "can_per_day", "recurring_due", "left", "paid"]);
function toUah(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toUah);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, MONEY_KEYS.has(k) && typeof v === "number" ? v / 100 : toUah(v)]),
    );
  }
  return value;
}

function month(value: string | undefined): string {
  if (value === undefined) return todayKyiv().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(value)) throw new HubError("Місяць має бути у форматі РРРР-ММ");
  return value;
}

export async function runFinCommand(args: string[], flags: Record<string, string | true>, stdin?: string): Promise<unknown> {
  try {
    return toUah(await run(args, flags, stdin));
  } catch (err) {
    if (err instanceof FinRefError) throw new HubError(err.message, 3);
    throw err;
  }
}

async function run(args: string[], flags: Record<string, string | true>, stdin?: string): Promise<unknown> {
  const [entity, action, a1, a2, a3] = args;

  switch (entity) {
    case undefined:
    case "help":
      return HELP;

    case "summary":
      return getMonthSummary(month(action), todayKyiv(), flags.card ? "card" : "events");

    case "accounts":
      return listAccounts();

    case "categorize":
      return orNotFound(await categorize(need(action, "id"), need(a1, "категорію"), flag(flags, "rule")), "Операцію");

    case "tx":
      switch (action) {
        case "list": {
          const category = flag(flags, "category");
          const kind = flag(flags, "kind");
          if (kind && !FIN_KINDS.includes(kind as FinKind)) throw new HubError(`kind: ${FIN_KINDS.join(" | ")}`);
          return listTransactions({
            month: flag(flags, "month") ? month(flag(flags, "month")) : undefined,
            // Списки — за датою списання (як у банку); --events — як на огляді «За подіями».
            basis: flags.events ? "events" : "card",
            categoryId: category ? (await resolveCategory(category)).id : undefined,
            kind: kind as FinKind | undefined,
            q: flag(flags, "q"),
            uncategorized: Boolean(flags.uncategorized),
            needsReview: Boolean(flags.review),
            tagId: flag(flags, "tag") ? (await resolveTagStrict(flag(flags, "tag")!)) : undefined,
            limit: flag(flags, "limit") ? Number(flag(flags, "limit")) : undefined,
          });
        }
        case "get":
          return orNotFound(await getTransaction(need(a1, "id")), "Операцію");
        case "add": {
          const result = await createTransaction(validate(finTxInput, readJson(a1, stdin)), { force: Boolean(flags.force) });
          if ("duplicates" in result) {
            throw new HubError("Схожа операція вже є. Оновіть наявну або повторіть з --force.", 2, toUah(result.duplicates));
          }
          return result.created;
        }
        case "import": {
          const items = readJson(a1, stdin);
          if (!Array.isArray(items)) throw new HubError("Очікувався масив операцій");
          const added: unknown[] = [];
          const skipped: unknown[] = [];
          const errors: unknown[] = [];
          // Однакові операції (дві однакові кави за день) — не дублікати: k-та така в пакеті додається,
          // лише якщо в базі їх ще менше за k. Тож повторний імпорт того самого файлу нічого не додає.
          const existing = new Map<string, string[]>();
          const seen = new Map<string, number>();
          for (const [index, item] of items.entries()) {
            const parsed = finTxInput.safeParse(item);
            if (!parsed.success) {
              errors.push({ index, item, error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
              continue;
            }
            const tx = parsed.data;
            const key = JSON.stringify([tx.date, tx.amount, tx.account ?? "", tx.description.trim().toLowerCase()]);
            if (!existing.has(key)) existing.set(key, (await findDuplicateTransactions({ date: tx.date, amount: tx.amount, account: tx.account, description: tx.description })).map((d) => d.id));
            const nth = (seen.get(key) ?? 0) + 1;
            seen.set(key, nth);
            if (existing.get(key)!.length >= nth) {
              skipped.push({ index, item, existing: existing.get(key) });
              continue;
            }
            try {
              const result = await createTransaction(tx, { force: true });
              if ("created" in result) added.push(result.created);
              else skipped.push({ index, item, existing: result.duplicates.map((d) => d.id) });
            } catch (err) {
              if (!(err instanceof FinRefError)) throw err;
              errors.push({ index, item, error: err.message });
            }
          }
          return {
            added: added.length,
            skipped: skipped.length,
            errors: errors.length,
            uncategorized: added.filter((t) => !(t as { category: string | null }).category && ["expense", "income"].includes((t as { kind: string }).kind)).length,
            added_items: added,
            skipped_items: skipped,
            error_items: errors,
          };
        }
        case "update":
          return orNotFound(await updateTransaction(need(a1, "id"), validate(finTxPatch, readJson(a2, stdin))), "Операцію");
        case "delete":
          await deleteTransaction(need(a1, "id"));
          return { deleted: a1 };
      }
      break;

    case "category":
      switch (action) {
        case "list":
          return listCategories();
        case "add":
          return createCategory(validate(finCategoryInput, readJson(a1, stdin)));
        case "rename":
          return renameCategory(need(a1, "id"), need(a2, "нову назву").trim());
        case "move":
          return moveCategory(need(a1, "id"), a2 && a2 !== "null" ? a2 : null);
        case "merge":
          return mergeCategory(need(a1, "id"), need(a2, "id категорії, куди злити"));
        case "delete":
          await deleteCategory(need(a1, "id"));
          return { deleted: a1 };
      }
      break;

    case "tag":
      switch (action) {
        case "list":
          return listTags();
        case "show": {
          const id = await resolveTagStrict(need(a1, "id або назву"));
          const [tag, by_category, transactions, candidates] = await Promise.all([
            getTag(id),
            tagBreakdown(id),
            listTransactions({ tagId: id }),
            tagCandidates(id),
          ]);
          return { ...tag, by_category, transactions, candidates };
        }
        case "add":
          return createTag(validate(finTagInput, readJson(a1, stdin)));
        case "update":
          return orNotFound(await updateTag(await resolveTagStrict(need(a1, "id або назву")), validate(finTagPatch, readJson(a2, stdin))), "Мітку");
        case "delete": {
          const id = await resolveTagStrict(need(a1, "id або назву"));
          await deleteTag(id);
          return { deleted: id };
        }
        case "mark": {
          const id = await resolveTagStrict(need(a1, "id або назву"));
          const ids = args.slice(3);
          return tagTransactions(id, ids.length ? ids : undefined);
        }
      }
      break;

    case "invest":
      switch (action) {
        case "list":
          return listInvestments();
        case "add": {
          const v = readJson(a1, stdin) as { name?: string; isin?: string; note?: string };
          if (!v?.name) throw new HubError('Потрібна назва: fin invest add \'{"name": "ОВДП UA4000…", "isin": "UA4000…"}\'', 1);
          return createInvestment({ name: v.name, isin: v.isin ?? null, note: v.note ?? null });
        }
        case "update":
          return orNotFound(await updateInvestment(need(a1, "id"), readJson(a2, stdin) as { name?: string; isin?: string | null; note?: string | null }), "Позицію");
        case "delete":
          await deleteInvestment(need(a1, "id"));
          return { deleted: a1 };
        case "link":
          return linkInvestment(need(a1, "id позиції").trim() === "null" ? null : a1!, args.slice(3));
        default:
          return {
            ...(await investSummary(month(action))),
            positions: await listInvestments(),
            transactions: await listTransactions({ invest: true }),
          };
      }

    case "refunds":
      if (action !== "link") throw new HubError("Використання: fin refunds link", 1);
      return suggestRefundLinks({ redo: Boolean(flags.redo) });
    case "rule":
      switch (action) {
        case "list":
          return listRules();
        case "add": {
          const rule = await saveRule(validate(finRuleInput, readJson(a1, stdin)));
          return { rule, ...(await applyRules()) };
        }
        case "delete":
          await deleteRule(need(a1, "id"));
          return { deleted: a1 };
        case "apply":
          return applyRules();
      }
      break;

    case "mono":
      switch (action) {
        case "accounts":
          return monoAccounts();
        case "connect":
          return monoConnect();
        case "webhook":
          return monoSetWebhook(need(a1, "адресу сайту"));
        case "sync": {
          const from = flag(flags, "from");
          if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new HubError("--from: РРРР-ММ-ДД");
          return monoSync(need(a1, "рахунок"), from);
        }
      }
      break;

    case "limit": {
      const basis = flags.card ? "card" : "events";
      switch (action) {
        case undefined:
          return listLimits(month(undefined), basis);
        case "set": {
          // limit set <група> <РРРР-ММ> <сума | 0 — прибрати>
          const parsed = finLimitAmount.safeParse(a3 === undefined || a3 === "" || a3 === "0" ? "" : a3);
          if (!parsed.success) throw new HubError(parsed.error.issues[0].message);
          return setLimitAmount(need(a1, "група"), month(need(a2, "місяць")), parsed.data);
        }
        case "show":
          return limitTransactions(need(a1, "група"), month(a2), basis);
        case "groups":
          return listLimitGroups();
        case "group":
          switch (a1) {
            case "add":
              return createLimitGroup(validate(finLimitGroupInput, readJson(a2, stdin)));
            case "update":
              return updateLimitGroup(need(a2, "група"), validate(finLimitGroupPatch, readJson(a3, stdin)));
            case "delete":
              return deleteLimitGroup(need(a2, "група"));
          }
          break;
        default:
          if (/^\d{4}-\d{2}$/.test(action)) return listLimits(action, basis);
      }
      break;
    }

    case "plan":
      switch (action) {
        case undefined:
          return getPlan(month(undefined), todayKyiv());
        case "list":
          return listPlanned(a1 === undefined ? undefined : month(a1));
        case "get":
          return orNotFound(await getPlanned(need(a1, "id")), "Запланований пункт");
        case "add":
          return createPlanned(validate(finPlannedInput, readJson(a1, stdin)));
        case "update":
          return orNotFound(await updatePlanned(need(a1, "id"), validate(finPlannedPatch, readJson(a2, stdin))), "Запланований пункт");
        case "delete":
          await deletePlanned(need(a1, "id"));
          return { deleted: a1 };
        case "paid":
          return orNotFound(await markPlannedPaid(need(a1, "id"), true, a2), "Запланований пункт");
        case "unpaid":
          return orNotFound(await markPlannedPaid(need(a1, "id"), false), "Запланований пункт");
        default:
          if (/^\d{4}-\d{2}$/.test(action)) return getPlan(action, todayKyiv());
      }
      break;

    case "recurring":
      switch (action) {
        case "list":
          return listRecurring();
        case "get":
          return orNotFound(await getRecurring(need(a1, "id")), "Регулярний платіж");
        case "add":
          return createRecurring(validate(finRecurringInput, readJson(a1, stdin)));
        case "update":
          return orNotFound(await updateRecurring(need(a1, "id"), validate(finRecurringPatch, readJson(a2, stdin))), "Регулярний платіж");
        case "delete":
          await deleteRecurring(need(a1, "id"));
          return { deleted: a1 };
        case "paid":
          return orNotFound(await markRecurringPaid(need(a1, "id"), a2), "Регулярний платіж");
        case "unpaid":
          return orNotFound(await undoRecurringPaid(need(a1, "id")), "Регулярний платіж");
      }
      break;
  }

  throw new HubError(`Невідома команда: fin ${args.join(" ")}\n\n${HELP}`);
}

/** Наявна мітка за id чи назвою; немає — помилка (створює лише tag add). */
async function resolveTagStrict(ref: string): Promise<string> {
  const found = (await listTags()).find((t) => t.id === ref || t.name.toLowerCase() === ref.trim().toLowerCase());
  if (!found) throw new HubError(`Мітку «${ref}» не знайдено. Створити: fin tag add '{"name": "${ref}"}'`, 3);
  return found.id;
}
