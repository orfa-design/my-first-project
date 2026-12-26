import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { Prose } from "@/components/ui";
import { SomedayList } from "./someday";
import {
  buildAgenda,
  dayMonthLabel,
  mapsUrl,
  rangeLabel,
  repeatLabel,
  weekdayShort,
  type AgendaDay,
  type Occurrence,
} from "@/lib/calendar";
import { daysBetween } from "@/lib/dates";
import { listCycles, listEvents, listSomeday, listTags } from "@/lib/data/calendar";
import { listLists } from "@/lib/data/lists";
import { todayKyiv } from "@/lib/dates";
import type { CalCycle, CalTag } from "@/lib/types";
import {
  deleteCycleAction,
  deleteEventAction,
  endCycleAction,
  startCycleAction,
  removePosterAction,
  skipOccurrenceAction,
} from "./actions";
import { AddEvent, EditEvent } from "./add-event";
import { Fold } from "./fold";
import { NextUp, TodayList } from "./today";
import { ListOpener, ListsSection, type ListKit } from "./lists";
import { calText, calTitle } from "./fonts";
import { PosterUpload } from "./poster-upload";
import "./calendar.css";

// Особистий календар: найближче — з першого погляду. Список по днях, а не сітка тижня.
// Сторінка накриває загальний макет сайту (як публічні сторінки), бо має власне оформлення «Папір».

export const metadata: Metadata = { title: "Календар" };

const longDate = new Intl.DateTimeFormat("uk-UA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export default function CalendarPage() {
  return (
    <div className={`cal ${calTitle.variable} ${calText.variable}`}>
      <main className="cal-wrap">
        <Suspense fallback={<p className="cal-muted">Завантажую…</p>}>
          <Calendar />
        </Suspense>
      </main>
    </div>
  );
}

async function Calendar() {
  await connection();
  const today = todayKyiv();
  const [events, lists, cycles, tags, someday] = await Promise.all([listEvents(), listLists(), listCycles(), listTags(), listSomeday()]);
  // Події для прив'язки списків: найближчі спершу; минулі — лише ті, до яких уже прив'язано список (для архіву).
  const linked = new Set(lists.map((l) => l.event_id));
  const lk: ListKit = {
    lists,
    today,
    events: events
      .map((e) => ({ e, last: e.weekdays ? (e.repeat_until ?? "9999-12-31") : (e.end_date ?? e.date) }))
      .filter(({ e, last }) => last >= today || linked.has(e.id))
      .sort((a, b) => a.e.date.localeCompare(b.e.date))
      .map(({ e, last }) => ({ id: e.id, title: e.title, date: e.date, label: dayMonthLabel(e.date), past: last < today })),
  };
  const agenda = buildAgenda(events, today);
  const laterCount = agenda.later.reduce((n, d) => n + d.items.length, 0);
  const pastCount = agenda.past.reduce((n, d) => n + d.items.length, 0);

  return (
    <>
      <header className="cal-head">
        <Link href="/" className="cal-back">← Усі розділи</Link>
        <div className="cal-kicker">{longDate.format(new Date(`${today}T00:00:00Z`))}</div>
        <h1>Мій календар</h1>
        <NextUp
          today={today}
          items={agenda.today.items
            .filter((o) => o.event.time)
            .map((o) => ({ time: o.event.time!.slice(0, 5), title: o.event.title }))}
        />
      </header>

      <section className="cal-sec">
        <h2>Сьогодні</h2>
        {agenda.ongoing.map((e) => (
          <EventRow
            key={e.id}
            o={{ event: e, date: e.date }}
            today={today}
            tags={tags} lk={lk}
            strip={
              <>
                🧳 <b>{e.title}</b> · день {daysBetween(e.date, today) + 1} з {daysBetween(e.date, e.end_date!) + 1} ·{" "}
                {e.end_date === today ? `останній день${e.end_time ? `, до ${e.end_time.slice(0, 5)}` : ""}` : `до ${dayMonthLabel(e.end_date!)}`}
              </>
            }
          />
        ))}
        <Day tags={tags} lk={lk} day={agenda.today} today={today} emptyText="Вільний день ✨" live />
      </section>

      <ListsSection kit={lk} />

      <Fold
        id="someday"
        summary={
          <h2>
            💭 Колись <small>· {someday.length || "порожньо"}</small>
          </h2>
        }
      >
        <SomedayList
          items={someday}
          tags={tags}
          today={today}
          notes={Object.fromEntries(someday.filter((i) => i.note).map((i) => [i.id, <Prose key={i.id}>{i.note ?? ""}</Prose>]))}
        />
      </Fold>

      <section className="cal-sec">
        <h2>Завтра</h2>
        <Day tags={tags} lk={lk} day={agenda.tomorrow} today={today} emptyText="Поки нічого не заплановано" />
      </section>

      {agenda.week.length > 0 && (
        <section className="cal-sec">
          <h2>Цей тиждень</h2>
          {agenda.week.map((d) => (
            <Day tags={tags} lk={lk} key={d.date} day={d} today={today} />
          ))}
        </section>
      )}

      <Fold
        id="later"
        summary={
          <h2>
            Пізніше <small>· {laterCount ? `${laterCount} ${plural(laterCount)}` : "порожньо"}</small>
          </h2>
        }
      >
        {agenda.later.length ? (
          agenda.later.map((d) => <Day tags={tags} lk={lk} key={d.date} day={d} today={today} />)
        ) : (
          <p className="cal-muted">Далі поки нічого немає.</p>
        )}
        {agenda.later.some((d) => d.items.some((o) => o.event.weekdays)) && (
          <p className="cal-muted cal-small">Регулярні події тут — лише найближчий повтор.</p>
        )}
      </Fold>

      <Cycles cycles={cycles} today={today} />

      <Fold
        id="past"
        summary={
          <h2>
            Минулі події <small>· {pastCount}</small>
          </h2>
        }
      >
        {agenda.past.length ? (
          agenda.past.map((d) => <Day tags={tags} lk={lk} key={d.date} day={d} today={today} past />)
        ) : (
          <p className="cal-muted">Минулих подій ще немає.</p>
        )}
      </Fold>

      <AddEvent today={today} tags={tags} />
    </>
  );
}

function plural(n: number): string {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return n % 10 === 1 && n % 100 !== 11 ? "подія" : few ? "події" : "подій";
}

function Day({
  tags,
  lk,
  day,
  today,
  emptyText,
  past = false,
  live = false,
}: {
  tags: CalTag[];
  lk: ListKit;
  day: AgendaDay;
  today: string;
  emptyText?: string;
  past?: boolean;
  /** Сьогоднішній день: лінія «зараз» і стан подій (минула / триває). */
  live?: boolean;
}) {
  return (
    <div className={`cal-day ${past ? "past" : ""}`}>
      <div className="cal-dh">
        <span className="cal-dow">{weekdayShort(day.date)}</span>
        <span className="cal-date">{dayMonthLabel(day.date)}</span>
      </div>
      {day.items.length && live ? (
        <TodayList
          today={today}
          items={day.items.map((o) => ({
            key: `${o.event.id}-${o.date}`,
            time: o.event.time ? o.event.time.slice(0, 5) : null,
            title: o.event.title,
            node: <EventRow o={o} today={today} tags={tags} lk={lk} />,
          }))}
        />
      ) : day.items.length ? (
        <ul>
          {day.items.map((o) => (
            <li key={`${o.event.id}-${o.date}`} className="cal-slot">
              <EventRow o={o} today={today} tags={tags} lk={lk} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="cal-free">{emptyText}</p>
      )}
    </div>
  );
}

/** Подія: рядок «час — назва»; натиснути — розгорнуться місце, нотатка, зображення й дії. */
function EventRow({ o, today, tags, lk, strip }: { o: Occurrence; today: string; tags: CalTag[]; lk: ListKit; strip?: ReactNode }) {
  const e = o.event;
  const eventLists = lk.lists.filter((l) => l.event_id === e.id);
  const extras = [eventLists.length && "☑️", e.place && "📍", e.note && "💬", e.url && "🔗", e.has_poster && "🖼"].filter(Boolean).join(" ");
  return (
    <div className={strip ? "cal-ongoing" : `cal-ev ${e.tag ? "tagged" : ""}`}>
      <details>
        <summary>
          {strip ?? <><span className={`cal-t ${e.time ? "" : "allday"}`}>{e.time ? e.time.slice(0, 5) : "весь день"}</span>
          <span className="cal-name">
            {e.tag && <span className="cal-who">{e.tag}</span>}
            {e.title}
            {e.weekdays && <span className="cal-rep" title="Повторюється">↻</span>}
            {e.end_date && e.end_date !== e.date && <span className="cal-range">{rangeLabel(e.date, e.end_date)}</span>}
          </span>
          {extras && <span className="cal-extras">{extras}</span>}</>}
        </summary>
        <div className="cal-more">
          {e.weekdays && (
            <p className="cal-muted">
              ↻ {repeatLabel(e.weekdays)}
              {e.repeat_until ? `, до ${dayMonthLabel(e.repeat_until)}` : ""}
            </p>
          )}
          {e.end_date && e.end_date !== e.date && (
            <p className="cal-muted">
              🗓 {dayMonthLabel(e.date)}
              {e.time ? `, ${e.time.slice(0, 5)}` : ""} → {dayMonthLabel(e.end_date)}
              {e.end_time ? `, ${e.end_time.slice(0, 5)}` : ""}
            </p>
          )}
          {e.place && e.place_no_map && <p>📍 {e.place}</p>}
          {e.place && !e.place_no_map && (
            <a href={mapsUrl(e.place)} target="_blank" rel="noreferrer" className="cal-map">
              📍 {e.place} <span>на мапі ↗</span>
            </a>
          )}
          {e.note && <Prose>{e.note}</Prose>}
          {e.url && (
            <a href={e.url} target="_blank" rel="noreferrer" className="cal-url">
              Сторінка події ↗
            </a>
          )}
          {e.has_poster && (
            <a href={`/calendar/poster/${e.id}?v=${e.poster_version}`} target="_blank" rel="noreferrer">
              {/* Картинка з бази, а не з зовнішнього сайту. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="cal-poster" src={`/calendar/poster/${e.id}?v=${e.poster_version}`} alt={e.title} loading="lazy" />
            </a>
          )}
          <div className="cal-actions">
            {e.weekdays && o.date >= today && (
              <form action={skipOccurrenceAction.bind(null, e.id, o.date)}>
                <button className="cal-link">Пропустити {dayMonthLabel(o.date)}</button>
              </form>
            )}
            {eventLists.map((l) => (
              <ListOpener key={l.id} list={l} kit={lk} />
            ))}
            <EditEvent event={e} today={today} tags={tags} />
            <PosterUpload eventId={e.id} label={e.has_poster ? "Замінити зображення" : "Додати зображення"} />
            {e.has_poster && (
              <form action={removePosterAction.bind(null, e.id)}>
                <button className="cal-link">Прибрати зображення</button>
              </form>
            )}
            <form action={deleteEventAction.bind(null, e.id)}>
              <ConfirmButton
                className="cal-link danger"
                message={e.weekdays ? `Видалити «${e.title}» разом з усіма повтореннями?` : `Видалити «${e.title}»?`}
              >
                {e.weekdays ? "Видалити всі повторення" : "Видалити"}
              </ConfirmButton>
            </form>
          </div>
        </div>
      </details>
    </div>
  );
}

const dayWord = (n: number) => {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return n % 10 === 1 && n % 100 !== 11 ? "день" : few ? "дні" : "днів";
};

const cycleRange = (c: CalCycle) =>
  c.end_date ? (c.end_date === c.start_date ? dayMonthLabel(c.start_date) : rangeLabel(c.start_date, c.end_date)) : `з ${dayMonthLabel(c.start_date)}`;

/** «🌸 Цикл»: окремий згорнутий блок — останні цикли, кнопки «почалися / закінчилися», історія. */
function Cycles({ cycles, today }: { cycles: CalCycle[]; today: string }) {
  const open = cycles.find((c) => !c.end_date);
  const last = cycles[0];
  const ago = last ? daysBetween(last.start_date, today) : 0;
  const line = open
    ? `триває · день ${daysBetween(open.start_date, today) + 1}`
    : cycles.length
      ? `${cycles.slice(0, 2).map(cycleRange).join(" · ")} · почалися ${ago === 0 ? "сьогодні" : `${ago} ${dayWord(ago)} тому`}`
      : "записів ще немає";

  return (
    <Fold
      id="cycle"
      summary={
        <div className="cal-cycle-head">
          <h2>🌸 Цикл</h2>
          <p className="cal-cycle-line">{line}</p>
        </div>
      }
    >
      <div className="cal-day cal-cycle">
        {open ? (
          <form action={endCycleAction.bind(null, open.id)} className="cal-cycle-form">
            <span>Закінчилися</span>
            <input type="date" name="date" defaultValue={today} min={open.start_date} max={today} aria-label="Дата кінця" />
            <button className="cal-link">Зберегти</button>
          </form>
        ) : (
          <form action={startCycleAction} className="cal-cycle-form">
            <span>Почалися</span>
            <input type="date" name="date" defaultValue={today} max={today} aria-label="Дата початку" />
            <button className="cal-link">Зберегти</button>
          </form>
        )}
        {cycles.length > 0 && (
          <ul className="cal-cycle-list">
            {cycles.map((c, i) => {
              const prev = cycles[i + 1];
              return (
                <li key={c.id}>
                  <div className="cal-cycle-row">
                    <b>{cycleRange(c)}</b>
                    <span className="cal-muted">
                      {c.end_date ? `${daysBetween(c.start_date, c.end_date) + 1} ${dayWord(daysBetween(c.start_date, c.end_date) + 1)}` : "триває"}
                      {prev && ` · через ${daysBetween(prev.start_date, c.start_date)} ${dayWord(daysBetween(prev.start_date, c.start_date))} після попереднього`}
                    </span>
                    <form action={deleteCycleAction.bind(null, c.id)}>
                      <ConfirmButton className="cal-more-btn" message={`Видалити запис «${cycleRange(c)}»?`}>
                        ×
                      </ConfirmButton>
                    </form>
                  </div>
                  {c.note && <p className="cal-muted cal-small-left">{c.note}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Fold>
  );
}
