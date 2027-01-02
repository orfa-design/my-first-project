"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import {
  applyRules,
  createCategory,
  createLimitGroup,
  createPlanned,
  deleteLimitGroup,
  setLimitAmount,
  updateLimitGroup,
  createRecurring,
  deletePlanned,
  createTag,
  createTransaction,
  deleteCategory,
  deleteRecurring,
  deleteTag,
  deleteTransaction,
  FinRefError,
  markPlannedPaid,
  markRecurringPaid,
  undoRecurringPaid,
  moveCategory,
  refundTargets,
  renameCategory,
  saveRule,
  tagTransactions,
  updateRecurring,
  updateTag,
  updateTransaction,
} from "@/lib/data/finance";
import type { FormState } from "@/lib/form";
import { finCategoryInput, finLimitAmount, finLimitGroupInput, finLimitGroupPatch, finPlannedInput, finRecurringInput, finTagInput, finTagPatch, finTxInput, finTxPatch, firstIssue } from "@/lib/schemas";

const str = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
};

/** Помилка посилань (немає категорії тощо) — повідомлення у форму, решта — далі. */
async function guarded(run: () => Promise<void>): Promise<FormState> {
  try {
    await run();
    refresh();
    return {};
  } catch (err) {
    if (err instanceof FinRefError) return { error: err.message };
    throw err;
  }
}

/** Вигляд огляду: «groups» — за категоріями, «list» — витрати за датою. Запам'ятовується в cookie на рік. */
export async function setViewAction(formData: FormData): Promise<void> {
  await requireSession();
  const view = formData.get("view") === "list" ? "list" : "groups";
  (await cookies()).set("fn_view", view, { path: "/finance", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
}

/** Як рахувати місяць: «events» — за подіями (типово), «card» — за датою списання. Cookie на рік. */
export async function setBasisAction(formData: FormData): Promise<void> {
  await requireSession();
  const basis = formData.get("basis") === "card" ? "card" : "events";
  (await cookies()).set("fn_basis", basis, { path: "/finance", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
}

/** Операція з форми «+» (готівка чи будь-що вручну). */
export async function addTxAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finTxInput.safeParse({
    date: str(formData, "date"),
    time: str(formData, "time"),
    amount: str(formData, "amount"),
    kind: str(formData, "kind") || "expense",
    account: str(formData, "account"),
    description: str(formData, "description"),
    category: str(formData, "category"),
    from_partner: formData.get("from_partner") === "on",
    note: str(formData, "note"),
    tag: str(formData, "tag"),
    source: "site",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await createTransaction(parsed.data, { force: true });
  });
}

/** Зміни в операції; rule — запам'ятати категорію для схожих описів. */
export async function updateTxAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  // Повернення: «За що повернули». Якщо прив'язку змінено, а категорію — ні, категорію бере з витрати.
  const linkField = formData.has("refund_of");
  const refundOf = linkField ? str(formData, "refund_of") : undefined;
  const relinked = linkField && refundOf !== str(formData, "refund_of_was");
  const categoryKept = str(formData, "category") === str(formData, "category_was");
  const parsed = finTxPatch.safeParse({
    date: str(formData, "date"),
    amount: str(formData, "amount"),
    kind: str(formData, "kind"),
    description: str(formData, "description"),
    category: relinked && refundOf && categoryKept ? undefined : str(formData, "category"),
    from_partner: formData.get("from_partner") === "on",
    note: str(formData, "note"),
    ...(formData.has("invest") ? { invest: str(formData, "invest") } : {}),
    // Нову прив'язку без своєї мітки — мітку бере з витрати.
    ...(formData.has("tag") && !(relinked && refundOf && !str(formData, "tag")) ? { tag: str(formData, "tag") } : {}),
    needs_review: false,
    ...(formData.has("budget_month") ? { budget_month: str(formData, "budget_month") } : {}),
    ...(linkField ? { refund_of: refundOf } : {}),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await updateTransaction(id, parsed.data);
    const pattern = str(formData, "rule_pattern").toLowerCase();
    if (formData.get("remember") === "on" && pattern.length > 1) {
      const kind = parsed.data.kind;
      const typeOnly = kind === "transfer" || kind === "ignored";
      const category = typeOnly ? null : (parsed.data.category ?? null);
      if (typeOnly || category) {
        await saveRule({ pattern, category, kind: typeOnly ? kind : null });
        await applyRules();
      }
    }
  });
}

export async function deleteTxAction(id: string): Promise<void> {
  await requireSession();
  await deleteTransaction(id);
  refresh();
}

// Регулярні платежі.

function recurringFields(formData: FormData) {
  return {
    title: str(formData, "title"),
    amount: str(formData, "amount"),
    category: str(formData, "category"),
    every_months: str(formData, "every_months") || "1",
    next_date: str(formData, "next_date"),
    installments_left: str(formData, "installments_left") || null,
    match: str(formData, "match"),
    note: str(formData, "note"),
    // Без перемикача (нова форма) — активний.
    active: formData.has("active_toggle") ? formData.get("active") === "on" : true,
  };
}

export async function saveRecurringAction(id: string | null, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finRecurringInput.safeParse(recurringFields(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    if (id) await updateRecurring(id, parsed.data);
    else await createRecurring(parsed.data);
  });
}

export async function deleteRecurringAction(id: string): Promise<void> {
  await requireSession();
  await deleteRecurring(id);
  refresh();
}

export async function paidRecurringAction(id: string): Promise<void> {
  await requireSession();
  await markRecurringPaid(id);
  refresh();
}

export async function unpaidRecurringAction(id: string): Promise<void> {
  await requireSession();
  await undoRecurringPaid(id);
  refresh();
}

// Категорії.

export async function addCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finCategoryInput.safeParse({ name: str(formData, "name"), parent: str(formData, "parent"), kind: str(formData, "kind") || "expense" });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await createCategory(parsed.data);
  });
}

export async function editCategoryAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const name = str(formData, "name");
  if (!name || name.includes("/")) return { error: "Назва — без «/» і не порожня" };
  return guarded(async () => {
    const renamed = await renameCategory(id, name);
    const parent = formData.get("parent");
    if (typeof parent === "string" && parent !== str(formData, "parent_was")) await moveCategory(renamed.id, parent || null);
  });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function deleteCategoryAction(id: string, _prev: FormState): Promise<FormState> {
  await requireSession();
  return guarded(() => deleteCategory(id));
}

/** Пошук витрати для прив'язки повернення (форма «За що повернули»). */
export async function findRefundTargetsAction(refundId: string, q: string, atLeast: boolean) {
  await requireSession();
  return refundTargets(refundId, { q: q.slice(0, 80), atLeast });
}

// Мітки.

function tagFields(formData: FormData) {
  return { name: str(formData, "name"), start_date: str(formData, "start_date"), end_date: str(formData, "end_date") };
}

export async function addTagAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finTagInput.safeParse(tagFields(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await createTag(parsed.data);
  });
}

export async function editTagAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finTagPatch.safeParse(tagFields(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await updateTag(id, parsed.data);
  });
}

export async function deleteTagAction(id: string): Promise<void> {
  await requireSession();
  await deleteTag(id);
  redirect("/finance/tags");
}

/** Позначити міткою всі витрати за її дні, що ще без мітки. */
export async function markTagAction(id: string): Promise<void> {
  await requireSession();
  await tagTransactions(id);
  refresh();
}

// «Заплановано».

export async function addPlanAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  // «Щомісяця» — це регулярний платіж: перша оплата — указана дата, далі того ж числа.
  if (str(formData, "repeat") === "monthly") {
    const next = str(formData, "due_date");
    if (!next) return { error: "Для щомісячного платежу вкажи дату першої оплати" };
    const rec = finRecurringInput.safeParse({
      title: str(formData, "title"),
      amount: str(formData, "amount"),
      category: str(formData, "category"),
      next_date: next,
      match: str(formData, "match"),
    });
    if (!rec.success) return { error: firstIssue(rec.error) };
    return guarded(async () => {
      await createRecurring(rec.data);
    });
  }
  const parsed = finPlannedInput.safeParse({
    title: str(formData, "title"),
    amount: str(formData, "amount"),
    month: str(formData, "month") || null,
    due_date: str(formData, "due_date"),
    category: str(formData, "category"),
    match: str(formData, "match"),
    note: str(formData, "note"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await createPlanned(parsed.data);
  });
}

export async function planPaidAction(id: string, paid: boolean): Promise<void> {
  await requireSession();
  await markPlannedPaid(id, paid);
  refresh();
}

export async function deletePlanAction(id: string): Promise<void> {
  await requireSession();
  await deletePlanned(id);
  refresh();
}

// Ліміти: групи (постійні) і сума на місяць.

const checkedCategories = (formData: FormData) =>
  formData.getAll("category").filter((v): v is string => typeof v === "string" && v !== "");

export async function addLimitGroupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finLimitGroupInput.safeParse({ title: str(formData, "title"), categories: checkedCategories(formData) });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await createLimitGroup(parsed.data);
  });
}

export async function editLimitGroupAction(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finLimitGroupPatch.safeParse({ title: str(formData, "title"), categories: checkedCategories(formData) });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await updateLimitGroup(id, parsed.data);
  });
}

export async function hideLimitGroupAction(id: string, hidden: boolean): Promise<void> {
  await requireSession();
  await updateLimitGroup(id, { hidden });
  refresh();
}

export async function deleteLimitGroupAction(id: string): Promise<void> {
  await requireSession();
  await deleteLimitGroup(id);
  refresh();
}

/** Сума групи на місяць; порожнє поле — цього місяця без ліміту. */
export async function setLimitAction(id: string, month: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireSession();
  const parsed = finLimitAmount.safeParse(str(formData, "amount").trim());
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  return guarded(async () => {
    await setLimitAmount(id, month, parsed.data);
  });
}
