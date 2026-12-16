"use client";

// Демо сервісу кондиціонерів «Клімат Сервіс»: вхідні звернення з усіх каналів, AI-агент веде розмову й записує клієнта,
// оператор може перехопити чат. Окремі розділи: розклад майстрів, клієнти, прайс і налаштування агента.
// Бекенду немає: розмови й налаштування зберігаються в localStorage браузера відвідувача.
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";

type Ch = "tg" | "vb" | "ph" | "ig";
type Status = "agent" | "human" | "booked" | "review";
type Msg = { from: "client" | "agent" | "op" | "log"; text: string };
type Order = { service: number; master: number; slot: number; price: number };
type Conv = { id: string; name: string; ch: Ch; at: string; status: Status; msgs: Msg[]; order?: Order; pending?: number; note?: string };
type Agent = { greeting: string; autoBook: boolean; remind: boolean; review: boolean };
type Db = { convs: Conv[]; prices: number[]; blocked: string[]; agent: Agent };

// Вікна на завтра: 9:00, 11:00, 13:00, 15:00, 17:00. Частина вже зайнята іншими заявками
const SLOTS = ["9:00", "11:00", "13:00", "15:00", "17:00"];
const TAKEN: [number, number][] = [[0, 0], [0, 1], [1, 1], [1, 2]];
const CH: Record<Ch, [string, string]> = { tg: ["TG", "bg-[#1d3b5c] text-[#5eb5ff]"], vb: ["VB", "bg-[#36255c] text-[#b48cff]"], ph: ["☎", "bg-[#1f3d2f] text-[#4ade80]"], ig: ["IG", "bg-[#4a1f37] text-[#ff7ab8]"] };
const TAG: Record<Status, string> = { agent: "bg-[#7c8cff]/15 text-[#a5b0ff]", human: "bg-[#ff8a5c]/15 text-[#ff8a5c]", booked: "bg-[#4ade80]/12 text-[#4ade80]", review: "bg-white/[0.06] text-[#8b8fa0]" };
const CHS = Object.keys(CH) as Ch[];

const T = {
  uk: {
    brand: "Клімат Сервіс",
    tagline: "агент відповідає цілодобово",
    demoBar: "Демо-платформа",
    site: "Сайт розробника",
    tabs: ["Звернення", "Розклад", "Клієнти", "Прайс", "Агент"],
    inbox: "Звернення",
    filters: ["Усі", "Потрібна людина", "Записані"],
    tags: { agent: "● Агент веде", human: "▲ Потрібна людина", booked: "✓ Записано", review: "★ Відгук" },
    channels: { tg: "Telegram", vb: "Viber", ph: "Дзвінок", ig: "Instagram" },
    take: "Перехопити розмову",
    back: "Повернути агенту",
    compose: "Напишіть клієнту",
    composeAgent: "Агент відповідає сам. Перехопіть розмову, щоб написати",
    send: "Надіслати",
    pick: "Відповідь клієнта",
    pickReply: (s: string) => `${s} підходить`,
    newConv: "+ Нове звернення",
    order: "Заявка",
    noOrder: "Заявки ще немає",
    fields: ["Послуга", "Коли", "Майстер", "Ціна"],
    tomorrow: "завтра",
    freeSlots: "Вільні вікна на завтра",
    moveHint: "Натисніть вільне вікно, щоб перенести заявку",
    today: "Сьогодні",
    todayKv: ["Без відповіді", "Перша відповідь", "Записано"],
    sec: "12 с",
    masters: ["Павло", "Сергій"],
    services: [["Чистка і діагностика", 30], ["Монтаж кондиціонера", 120], ["Заправка фреоном", 45]] as [string, number][],
    log: { slots: "перевірив розклад майстрів", created: (n: number, m: string, s: string) => `створив заявку №${n}, ${m}, ${s}`, remind: (s: string) => `запланував нагадування на ${s}`, moved: (m: string, s: string) => `перенесено: ${m}, ${s}`, op: "оператор перехопив розмову", backAgent: "розмову повернуто агенту", handoff: "передав людині: підтвердити запис" },
    booked: (s: string, m: string) => `Записав на завтра о ${s}, приїде майстер ${m}.`,
    remindTxt: " За годину нагадаю тут.",
    reviewTxt: " Після візиту попрошу оцінку.",
    movedMsg: (s: string, m: string) => `Ми перенесли ваш візит на завтра о ${s}, приїде майстер ${m}.`,
    scripts: [
      { name: "Андрій Сидоренко", ch: "tg" as Ch, ask: "Добрий вечір. Кондиціонер у спальні почав текти всередину, можна майстра завтра?", service: 0, offer: (p: number) => `Найчастіше це забитий дренаж, чистка з діагностикою коштує $${p}. Завтра є вільні вікна:` },
      { name: "Ірина Мельник", ch: "vb" as Ch, ask: "Вітаю. Купили кондиціонер, потрібен монтаж у квартиру на 9 поверсі.", service: 1, offer: (p: number) => `Монтаж зі стандартною трасою до 3 м коштує $${p}, займає 3–4 години. Завтра можемо:` },
      { name: "Кавʼярня «Зерно»", ch: "ig" as Ch, ask: "Кондиціонер у залі дме теплим повітрям, можна подивитись?", service: 2, offer: (p: number) => `Схоже, не вистачає фреону. Діагностика і заправка від $${p}. Вільно завтра:` },
    ],
    // Розклад
    schedTitle: "Розклад майстрів на завтра",
    schedHint: "Натисніть вільне вікно, щоб закрити його (перерва, виїзд за місто). Агент не пропонуватиме закриті вікна. Натисніть заявку, щоб відкрити розмову.",
    cell: { free: "Вільно", other: "Інша заявка", blocked: "Закрито" },
    loadOf: (a: number, b: number) => `зайнято ${a} з ${b}`,
    // Клієнти
    search: "Пошук за імʼям",
    all: "Усі",
    nothing: "Нічого не знайдено",
    pickClient: "Оберіть клієнта, щоб побачити картку.",
    lastMsg: "Останнє повідомлення",
    msgs: "Повідомлень",
    paid: "Сума заявок",
    note: "Нотатка менеджера",
    notePh: "Наприклад: офіс, 3 блоки, вхід з двору",
    openChat: "Відкрити розмову",
    // Прайс
    priceHint: "Агент одразу називає нову ціну в нових розмовах. Наявні заявки зберігають свою ціну, поки ви не застосуєте нову.",
    priceSay: "Агент скаже",
    ordersTomorrow: (n: number, s: number) => `заявок на завтра: ${n} · $${s}`,
    apply: "Застосувати до заявок на завтра",
    totalTomorrow: "Сума заявок на завтра",
    // Агент
    agentTitle: "Налаштування агента",
    greeting: "Привітання на початку розмови",
    toggles: [["autoBook", "Записувати клієнта самостійно", "Якщо вимкнено, агент пропонує вікна й передає розмову менеджеру"], ["remind", "Нагадувати за годину до візиту", "Агент пише клієнту в той самий месенджер"], ["review", "Просити оцінку після візиту", "Оцінки збираються у звернення з позначкою «Відгук»"]] as [keyof Agent, string, string][],
    preview: "Як відповість агент",
    previewAsk: "Добрий день, потрібна чистка кондиціонера.",
    // Огляд на першому екрані
    ov: { attention: "Потребує уваги", allClear: "Нічого термінового", blockedN: (n: number) => `Закриті вікна в розкладі: ${n}`, priceOld: (s: string) => `Стара ціна в заявках: ${s}`, load: "Завантаження майстрів", byCh: "Звернення за каналами" },
    demo: "Демо-проєкт. Дані вигадані, зміни зберігаються лише у вашому браузері.",
    reset: "Скинути демо",
    defaultGreeting: "Добрий день, це Клімат Сервіс.",
    seed: [
      { id: "c1", name: "+380 00 000 00 01", ch: "ph" as Ch, at: "22:18", status: "booked" as Status, msgs: [{ from: "client", text: "Дзвінок 2:14. Потрібен монтаж кондиціонера в квартиру на Оболоні." }, { from: "agent", text: "Монтаж коштує $120. Завтра вільно об 11:00 або 15:00." }, { from: "client", text: "Давайте об 11:00" }, { from: "log", text: "створив заявку №2185, Павло, 11:00" }, { from: "agent", text: "Записав, приїде майстер Павло." }], order: { service: 1, master: 0, slot: 1, price: 120 } },
      { id: "c2", name: "Олена Гуменюк", ch: "vb" as Ch, at: "21:56", status: "human" as Status, msgs: [{ from: "client", text: "Хочемо почистити три кондиціонери в офісі. Буде знижка?" }, { from: "agent", text: "Чистка одного коштує $30. Про знижку на кілька блоків вирішує менеджер, я передав йому розмову." }, { from: "log", text: "передав людині: запит на знижку" }] },
      { id: "c3", name: "Дмитро Коваль", ch: "tg" as Ch, at: "20:30", status: "booked" as Status, msgs: [{ from: "client", text: "Треба заправити кондиціонер, гріє погано." }, { from: "agent", text: "Діагностика і заправка від $45. Завтра є 13:00." }, { from: "client", text: "Ок" }, { from: "log", text: "створив заявку №2183, Сергій, 13:00" }], order: { service: 2, master: 1, slot: 2, price: 45 } },
      { id: "c4", name: "Віктор Л.", ch: "tg" as Ch, at: "19:02", status: "review" as Status, msgs: [{ from: "agent", text: "Віктор, майстер Павло сьогодні у вас був. Як оціните роботу від 1 до 5?" }, { from: "client", text: "5, усе швидко і чисто, дякую" }, { from: "log", text: "зберіг відгук: 5" }] },
    ],
  },
  en: {
    brand: "Klimat Service",
    tagline: "the agent replies 24/7",
    demoBar: "Demo platform",
    site: "Developer's site",
    tabs: ["Inbox", "Schedule", "Clients", "Price list", "Agent"],
    inbox: "Inbox",
    filters: ["All", "Needs a human", "Booked"],
    tags: { agent: "● Agent on", human: "▲ Needs a human", booked: "✓ Booked", review: "★ Review" },
    channels: { tg: "Telegram", vb: "Viber", ph: "Call", ig: "Instagram" },
    take: "Take over",
    back: "Hand back to agent",
    compose: "Write to the client",
    composeAgent: "The agent replies on its own. Take over to write",
    send: "Send",
    pick: "Client's reply",
    pickReply: (s: string) => `${s} works`,
    newConv: "+ New request",
    order: "Job",
    noOrder: "No job yet",
    fields: ["Service", "When", "Technician", "Price"],
    tomorrow: "tomorrow",
    freeSlots: "Free slots tomorrow",
    moveHint: "Click a free slot to move the job",
    today: "Today",
    todayKv: ["Unanswered", "First reply", "Booked"],
    sec: "12 s",
    masters: ["Pavlo", "Serhii"],
    services: [["Cleaning and diagnostics", 30], ["AC installation", 120], ["Refrigerant refill", 45]] as [string, number][],
    log: { slots: "checked technicians' schedule", created: (n: number, m: string, s: string) => `created job #${n}, ${m}, ${s}`, remind: (s: string) => `scheduled a reminder for ${s}`, moved: (m: string, s: string) => `moved: ${m}, ${s}`, op: "operator took over", backAgent: "handed back to agent", handoff: "handed to a human: confirm the booking" },
    booked: (s: string, m: string) => `Booked for tomorrow at ${s}, technician ${m} will come.`,
    remindTxt: " I'll remind you here an hour before.",
    reviewTxt: " After the visit I'll ask for a rating.",
    movedMsg: (s: string, m: string) => `We've moved your visit to tomorrow at ${s}, technician ${m} will come.`,
    scripts: [
      { name: "Andrii Sydorenko", ch: "tg" as Ch, ask: "Good evening. The AC in the bedroom started leaking inside, can a technician come tomorrow?", service: 0, offer: (p: number) => `Usually it's a clogged drain. Cleaning with diagnostics is $${p}. Free slots tomorrow:` },
      { name: "Iryna Melnyk", ch: "vb" as Ch, ask: "Hi. We bought an AC and need it installed in a 9th floor flat.", service: 1, offer: (p: number) => `Installation with a standard line up to 3 m is $${p} and takes 3–4 hours. Tomorrow we can do:` },
      { name: "Zerno coffee shop", ch: "ig" as Ch, ask: "The AC in our hall blows warm air, can you take a look?", service: 2, offer: (p: number) => `Looks like low refrigerant. Diagnostics and refill from $${p}. Free tomorrow:` },
    ],
    schedTitle: "Technicians' schedule for tomorrow",
    schedHint: "Click a free slot to close it (a break, an out-of-town job). The agent won't offer closed slots. Click a job to open the chat.",
    cell: { free: "Free", other: "Other job", blocked: "Closed" },
    loadOf: (a: number, b: number) => `${a} of ${b} taken`,
    search: "Search by name",
    all: "All",
    nothing: "Nothing found",
    pickClient: "Pick a client to see their card.",
    lastMsg: "Last message",
    msgs: "Messages",
    paid: "Jobs total",
    note: "Manager's note",
    notePh: "For example: office, 3 units, entrance from the yard",
    openChat: "Open chat",
    priceHint: "The agent quotes the new price in new chats right away. Existing jobs keep their price until you apply the new one.",
    priceSay: "The agent will say",
    ordersTomorrow: (n: number, s: number) => `jobs tomorrow: ${n} · $${s}`,
    apply: "Apply to tomorrow's jobs",
    totalTomorrow: "Tomorrow's jobs total",
    agentTitle: "Agent settings",
    greeting: "Greeting at the start of a chat",
    toggles: [["autoBook", "Book the client on its own", "If off, the agent offers slots and hands the chat to a manager"], ["remind", "Remind an hour before the visit", "The agent writes in the same messenger"], ["review", "Ask for a rating after the visit", "Ratings land in the inbox marked “Review”"]] as [keyof Agent, string, string][],
    preview: "How the agent will reply",
    previewAsk: "Hi, I need my AC cleaned.",
    ov: { attention: "Needs attention", allClear: "Nothing urgent", blockedN: (n: number) => `Closed slots in the schedule: ${n}`, priceOld: (s: string) => `Old price in jobs: ${s}`, load: "Technicians' load", byCh: "Requests by channel" },
    demo: "Demo project. Data is made up; changes stay in your browser only.",
    reset: "Reset demo",
    defaultGreeting: "Hello, this is Klimat Service.",
    seed: [
      { id: "c1", name: "+380 00 000 00 01", ch: "ph" as Ch, at: "22:18", status: "booked" as Status, msgs: [{ from: "client", text: "Call 2:14. Need an AC installed in a flat in Obolon." }, { from: "agent", text: "Installation is $120. Tomorrow 11:00 or 15:00 are free." }, { from: "client", text: "11:00, please" }, { from: "log", text: "created job #2185, Pavlo, 11:00" }, { from: "agent", text: "Booked, technician Pavlo will come." }], order: { service: 1, master: 0, slot: 1, price: 120 } },
      { id: "c2", name: "Olena Humeniuk", ch: "vb" as Ch, at: "21:56", status: "human" as Status, msgs: [{ from: "client", text: "We want three ACs cleaned in our office. Any discount?" }, { from: "agent", text: "Cleaning one unit is $30. A manager decides on multi-unit discounts, I've passed the chat on." }, { from: "log", text: "handed to a human: discount request" }] },
      { id: "c3", name: "Dmytro Koval", ch: "tg" as Ch, at: "20:30", status: "booked" as Status, msgs: [{ from: "client", text: "Need a refrigerant refill, the AC barely heats." }, { from: "agent", text: "Diagnostics and refill from $45. Tomorrow 13:00 is free." }, { from: "client", text: "Ok" }, { from: "log", text: "created job #2183, Serhii, 13:00" }], order: { service: 2, master: 1, slot: 2, price: 45 } },
      { id: "c4", name: "Viktor L.", ch: "tg" as Ch, at: "19:02", status: "review" as Status, msgs: [{ from: "agent", text: "Viktor, technician Pavlo visited you today. How would you rate the work from 1 to 5?" }, { from: "client", text: "5, quick and clean, thanks" }, { from: "log", text: "saved review: 5" }] },
    ],
  },
};

const fresh = (lang: "uk" | "en"): Db => ({
  convs: T[lang].seed.map((c) => ({ ...c, msgs: c.msgs.map((m) => ({ ...m, from: m.from as Msg["from"] })) })),
  prices: T[lang].services.map(([, p]) => p),
  blocked: [],
  agent: { greeting: T[lang].defaultGreeting, autoBook: true, remind: true, review: true },
});

export function Klimat({ locale }: { locale: string }) {
  const lang = locale === "en" ? "en" : "uk";
  const t = T[lang];
  const key = `klimat:${lang}:v3`;

  const [db, setDb] = useState<Db>(() => fresh(lang));
  const { convs, prices, blocked, agent } = db;
  const [tab, setTab] = useState(0);
  const [sel, setSel] = useState("c2");
  const [filter, setFilter] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [chFilter, setChFilter] = useState<Ch | "all">("all");
  const [clientSel, setClientSel] = useState<string | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem(key);
    if (!raw) return;
    try {
      const saved = JSON.parse(raw);
      const okConvs = Array.isArray(saved?.convs) && saved.convs.every((c: Conv) => c?.id && CH[c.ch as Ch] && Array.isArray(c.msgs));
      const okPrices = Array.isArray(saved?.prices) && saved.prices.length === t.services.length && saved.prices.every((p: unknown) => typeof p === "number" && p >= 0);
      const a = saved?.agent;
      const okAgent = a && typeof a.greeting === "string" && [a.autoBook, a.remind, a.review].every((v) => typeof v === "boolean");
      if (!okConvs || !okPrices || !okAgent || !Array.isArray(saved.blocked)) throw 0;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- одноразове читання localStorage після монтування
      setDb(saved);
    } catch {
      localStorage.removeItem(key);
    }
  }, [key, t.services.length]);

  const save = (patch: Partial<Db>) => {
    const next = { ...db, ...patch };
    setDb(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  const saveConvs = (next: Conv[]) => save({ convs: next });
  const patch = (id: string, f: (c: Conv) => Conv) => saveConvs(convs.map((c) => (c.id === id ? f(c) : c)));

  const isBlocked = (master: number, slot: number) => blocked.includes(`${master}-${slot}`);
  const owner = (master: number, slot: number, except?: string) => convs.find((c) => c.id !== except && c.order?.master === master && c.order.slot === slot);
  const other = (master: number, slot: number) => TAKEN.some(([m, s]) => m === master && s === slot);
  const taken = (master: number, slot: number, except?: string) => other(master, slot) || isBlocked(master, slot) || !!owner(master, slot, except);
  const firstFree = () => {
    const out: [number, number][] = [];
    SLOTS.forEach((_, s) => { const m = [0, 1].find((m) => !taken(m, s)); if (m !== undefined) out.push([m, s]); });
    return out.slice(0, 3);
  };

  const conv = convs.find((c) => c.id === sel) ?? convs[0];
  const shown = convs.filter((c) => (filter === 1 ? c.status === "human" : filter === 2 ? c.status === "booked" : true));
  const counts = [convs.length, convs.filter((c) => c.status === "human").length, convs.filter((c) => c.status === "booked").length];
  const openConv = (id: string) => { setSel(id); setTab(0); setFilter(0); setMobileOpen(true); };

  // Нове звернення: клієнт пише, агент за мить відповідає й пропонує вільні вікна
  const incoming = () => {
    const n = convs.filter((c) => c.pending !== undefined || c.id.startsWith("n")).length;
    const sc = t.scripts[n % t.scripts.length];
    const id = `n${n}-${convs.length}`;
    const c: Conv = { id, name: sc.name, ch: sc.ch, at: lang === "en" ? "now" : "щойно", status: "agent", msgs: [{ from: "client", text: sc.ask }], pending: sc.service };
    saveConvs([c, ...convs]);
    openConv(id);
  };
  // Перша відповідь агента залежить від налаштувань: привітання, ціна з прайсу, самостійний запис чи передача людині
  const firstReply = (service: number) => `${agent.greeting.trim() ? `${agent.greeting.trim()} ` : ""}${t.scripts.find((s) => s.service === service)!.offer(prices[service])}`;
  const bookedText = (s: string, m: string) => t.booked(s, m) + (agent.remind ? t.remindTxt : "") + (agent.review ? t.reviewTxt : "");
  useEffect(() => {
    if (!conv || conv.status !== "agent" || conv.pending === undefined || conv.msgs.length !== 1) return;
    const service = conv.pending;
    const id = setTimeout(
      () =>
        patch(conv.id, (c) => ({
          ...c,
          status: agent.autoBook ? "agent" : "human",
          msgs: [...c.msgs, { from: "log", text: t.log.slots }, { from: "agent", text: firstReply(service) }, ...(agent.autoBook ? [] : [{ from: "log" as const, text: t.log.handoff }])],
        })),
      900,
    );
    return () => clearTimeout(id);
  });

  const book = (c: Conv, [m, s]: [number, number]) => {
    const service = c.pending ?? 0;
    const num = 2187 + convs.filter((x) => x.order).length;
    const remind = `${parseInt(SLOTS[s]) - 1}:00`;
    const log = agent.remind ? `${t.log.created(num, t.masters[m], SLOTS[s])}\n${t.log.remind(remind)}` : t.log.created(num, t.masters[m], SLOTS[s]);
    patch(c.id, (x) => ({
      ...x,
      status: "booked",
      pending: undefined,
      order: { service, master: m, slot: s, price: prices[service] },
      msgs: [...x.msgs, { from: "client", text: t.pickReply(SLOTS[s]) }, { from: "log", text: log }, { from: x.status === "human" ? "op" : "agent", text: bookedText(SLOTS[s], t.masters[m]) }],
    }));
  };
  const move = (m: number, s: number) => {
    if (!conv.order) return;
    patch(conv.id, (x) => ({ ...x, order: { ...x.order!, master: m, slot: s }, msgs: [...x.msgs, { from: "log", text: t.log.moved(t.masters[m], SLOTS[s]) }, { from: "op", text: t.movedMsg(SLOTS[s], t.masters[m]) }] }));
  };
  const sendOp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    patch(conv.id, (x) => ({ ...x, msgs: [...x.msgs, { from: "op", text: draft.trim() }] }));
    setDraft("");
  };
  const toggleHuman = () =>
    patch(conv.id, (x) => (x.status === "human" ? { ...x, status: x.order ? "booked" : "agent", msgs: [...x.msgs, { from: "log", text: t.log.backAgent }] } : { ...x, status: "human", msgs: [...x.msgs, { from: "log", text: t.log.op }] }));
  const toggleBlock = (m: number, s: number) => save({ blocked: isBlocked(m, s) ? blocked.filter((b) => b !== `${m}-${s}`) : [...blocked, `${m}-${s}`] });

  const offering = (conv.status === "agent" || conv.status === "human") && conv.pending !== undefined && conv.msgs.length >= 3;
  const orders = convs.filter((c) => c.order);
  const cq = query.trim().toLowerCase();
  const clients = convs.filter((c) => (chFilter === "all" || c.ch === chFilter) && c.name.toLowerCase().includes(cq));
  const client = convs.find((c) => c.id === clientSel);

  const muted = "text-[#8b8fa0]";
  const btn = "inline-flex h-11 items-center justify-center rounded-[10px] bg-[#7c8cff] px-4 text-sm font-semibold text-[#0b0c10] transition hover:brightness-110 disabled:opacity-40";
  const ghost = "inline-flex h-11 items-center justify-center rounded-[10px] border border-white/10 px-4 text-sm transition hover:bg-white/[0.05]";
  const box = "rounded-xl border border-white/[0.07] bg-[#161920] p-4";
  const field = "h-11 w-full min-w-0 rounded-[10px] border border-white/10 bg-white/[0.04] px-3 text-sm outline-none placeholder:text-[#8b8fa0] focus:border-[#7c8cff]";
  const pill = "h-11 shrink-0 rounded-lg border border-white/[0.07] px-3 text-xs text-[#8b8fa0] aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-[#0b0c10]";
  const page = "mx-auto w-full max-w-5xl p-4 sm:p-6";

  const inbox = (
        <div className="grid flex-1 grid-cols-[minmax(0,1fr)] md:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[330px_minmax(0,1fr)_320px]">
          <section aria-label={t.inbox} className={`border-r border-white/[0.07] bg-[#111319] ${mobileOpen ? "hidden md:block" : ""}`}>
            <header className="border-b border-white/[0.07] p-4">
              <div className="flex flex-wrap gap-1.5">
                {t.filters.map((f, i) => (
                  <button key={f} type="button" aria-pressed={filter === i} onClick={() => setFilter(i)} className={pill}>{f} {counts[i]}</button>
                ))}
              </div>
            </header>
            <ul>
              {shown.map((c) => (
                <li key={c.id}>
                  <button type="button" aria-current={c.id === conv.id} onClick={() => { setSel(c.id); setMobileOpen(true); }} className="flex w-full gap-2.5 border-b border-white/[0.07] px-4 py-3 text-left transition-colors hover:bg-white/[0.03] aria-[current=true]:bg-[#7c8cff]/[0.08] aria-[current=true]:shadow-[inset_2px_0_0_#7c8cff]">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-[9px] text-xs font-bold ${CH[c.ch][1]}`}>{CH[c.ch][0]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-2"><span className="truncate text-sm font-semibold">{c.name}</span><span className={`shrink-0 text-[11px] ${muted}`}>{c.at}</span></span>
                      <span className={`block truncate text-xs ${muted}`}>{[...c.msgs].reverse().find((m) => m.from !== "log")?.text}</span>
                      <span className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${TAG[c.status]}`}>{t.tags[c.status]}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-label={conv.name} className={`flex min-w-0 flex-col ${mobileOpen ? "" : "hidden md:flex"}`}>
            <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button type="button" onClick={() => setMobileOpen(false)} aria-label={t.inbox} className={`grid size-10 place-items-center md:hidden ${muted}`}>‹</button>
                <span className="min-w-0"><span className="block truncate font-semibold">{conv.name}</span><span className={`block text-xs ${muted}`}>{t.channels[conv.ch]} · {t.tags[conv.status]}</span></span>
              </div>
              <button type="button" onClick={toggleHuman} className={`${ghost} shrink-0`}>{conv.status === "human" ? t.back : t.take}</button>
            </header>
            <div aria-live="polite" className="flex flex-1 flex-col gap-3 px-4 py-5 sm:px-7">
              {conv.msgs.map((m, i) =>
                m.from === "log" ? (
                  <p key={i} className={`max-w-[85%] self-end rounded-[10px] border border-white/[0.07] bg-[#0e1015] px-3 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-line ${muted}`}>
                    {m.text.split("\n").map((l) => <span key={l} className="block">→ <span className={l.includes("№") || l.includes("#") ? "text-[#4ade80]" : ""}>{l}</span></span>)}
                  </p>
                ) : (
                  <p key={i} className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[13px] md:max-w-[62%] ${m.from === "client" ? "self-start rounded-bl-md border border-white/[0.07] bg-[#161920]" : m.from === "op" ? "self-end rounded-br-md bg-white text-[#0b0c10]" : "self-end rounded-br-md bg-[#7c8cff] text-[#0b0c10]"}`}>{m.text}</p>
                ),
              )}
              {conv.status === "agent" && conv.msgs.length === 1 && <p className={`self-end text-xs ${muted}`}>···</p>}
            </div>
            <div className="grid gap-3 border-t border-white/[0.07] p-3 sm:p-4">
              {offering && (
                <div>
                  <p className={`mb-2 text-xs ${muted}`}>{t.pick}</p>
                  <div className="flex flex-wrap gap-2">{firstFree().map(([m, s]) => <button key={s} type="button" onClick={() => book(conv, [m, s])} className={ghost}>{t.pickReply(SLOTS[s])}</button>)}</div>
                </div>
              )}
              {conv.status === "human" ? (
                <form onSubmit={sendOp} className="flex gap-2">
                  <label className="sr-only" htmlFor="op-msg">{t.compose}</label>
                  <input id="op-msg" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t.compose} className={field} />
                  <button type="submit" disabled={!draft.trim()} className={btn}>{t.send}</button>
                </form>
              ) : (
                !offering && <p className={`text-sm ${muted}`}>{t.composeAgent}</p>
              )}
            </div>
          </section>

          <aside className={`grid content-start gap-4 border-white/[0.07] bg-[#111319] p-4 md:col-span-2 md:border-t xl:col-span-1 xl:border-t-0 xl:border-l ${mobileOpen ? "" : "hidden md:grid"}`}>
            <div className={box}>
              {conv.order ? (
                <>
                  <div className="mb-3 flex items-center justify-between"><span className="font-semibold">{t.order}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TAG.booked}`}>{t.tags.booked}</span></div>
                  <dl className="grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-xs">
                    {[t.services[conv.order.service][0], `${t.tomorrow}, ${SLOTS[conv.order.slot]}`, t.masters[conv.order.master], `$${conv.order.price}`].map((v, i) => (
                      <div key={i} className="contents"><dt className={muted}>{t.fields[i]}</dt><dd>{v}</dd></div>
                    ))}
                  </dl>
                </>
              ) : (
                <p className={`text-sm ${muted}`}>{t.noOrder}</p>
              )}
            </div>
            {conv.order && <div className={box}>
              <p className="font-semibold">{t.freeSlots}</p>
              <p className={`mt-1 text-xs ${muted}`}>{t.moveHint}</p>
              {t.masters.map((name, m) => (
                <div key={name} className="mt-3">
                  <p className={`mb-1.5 text-xs ${muted}`}>{name}</p>
                  <div className="grid grid-cols-5 gap-1">
                    {SLOTS.map((s, i) => {
                      const mine = conv.order?.master === m && conv.order.slot === i;
                      const off = !mine && taken(m, i, conv.id);
                      return (
                        <button key={s} type="button" disabled={off} aria-pressed={mine} onClick={() => !mine && move(m, i)} className="h-11 rounded-lg border border-white/[0.07] text-[11px] disabled:cursor-default disabled:text-[#4b4f5e] aria-pressed:border-[#7c8cff] aria-pressed:bg-[#7c8cff] aria-pressed:font-semibold aria-pressed:text-[#0b0c10] data-[off=true]:line-through" data-off={off}>{s}</button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>}
            <div className={box}>
              <p className="mb-2 font-semibold">{t.today}</p>
              <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-xs">
                {[0, t.sec, `${counts[2]} ${lang === "en" ? "of" : "з"} ${counts[0]}`].map((v, i) => (
                  <div key={i} className="contents"><dt className={muted}>{t.todayKv[i]}</dt><dd className={i === 0 ? "text-[#4ade80]" : ""}>{v}</dd></div>
                ))}
              </dl>
            </div>
          </aside>
        </div>
  );

  // Перший екран: підсумки, робоча скринька, під нею «Потребує уваги», завантаження майстрів і канали
  const total = orders.reduce((sum, c) => sum + c.order!.price, 0);
  const staleSvc = t.services.map(([n], i) => (orders.some((c) => c.order!.service === i && c.order!.price !== prices[i]) ? n : null)).filter((x) => x !== null);
  const attention = [
    ...convs.filter((c) => c.status === "human").map((c) => ({ k: c.id, txt: `${c.name} · ${t.tags.human}`, go: () => openConv(c.id) })),
    ...(blocked.length ? [{ k: "blocked", txt: t.ov.blockedN(blocked.length), go: () => setTab(1) }] : []),
    ...staleSvc.map((n) => ({ k: n, txt: t.ov.priceOld(n), go: () => setTab(3) })),
  ];
  const chCount = CHS.map((ch) => convs.filter((c) => c.ch === ch).length);
  const chMax = Math.max(...chCount, 1);
  const panel = "min-w-0 rounded-xl border border-white/[0.07] bg-[#111319] p-4 sm:p-5";
  const kpis: [string, string | number, string][] = [[t.filters[0], counts[0], ""], [t.filters[1], counts[1], "text-[#ff8a5c]"], [t.filters[2], counts[2], "text-[#4ade80]"], [t.totalTomorrow, `$${total}`, ""]];
  const overview = (
    <main className="grid w-full min-w-0 flex-1 grid-cols-1 content-start gap-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight">{t.inbox}</h1><p className={`text-xs ${muted}`}>{t.brand} · {t.tagline}</p></div>
        <dl className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          {kpis.map(([k, val, c]) => (
            <div key={k} className="min-w-0 rounded-xl border border-white/[0.07] bg-[#111319] px-3.5 py-2"><dt className={`truncate text-[11px] ${muted}`}>{k}</dt><dd className={`text-lg font-semibold ${c}`}>{val}</dd></div>
          ))}
        </dl>
      </div>
      <div className="flex min-w-0 overflow-hidden rounded-xl border border-white/[0.07] md:min-h-[560px]">{inbox}</div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section aria-label={t.ov.attention} className={panel}>
          <h2 className="font-semibold">{t.ov.attention}</h2>
          {attention.length ? (
            <ul className="mt-3 grid gap-2">
              {attention.map((a) => (
                <li key={a.k}>
                  <button type="button" onClick={a.go} className="flex min-h-11 w-full items-center gap-3 rounded-[10px] bg-white/[0.04] px-3.5 py-2.5 text-left text-[13px] hover:bg-white/[0.07]">
                    <span className="size-2 shrink-0 rounded-full bg-[#ff8a5c]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">{a.txt}</span>
                    <span aria-hidden="true" className={muted}>→</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-[#4ade80]">{t.ov.allClear}</p>}
        </section>
        <section aria-label={t.ov.load} className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{t.ov.load}</h2>
            <button type="button" onClick={() => setTab(1)} className={`min-h-10 text-sm ${muted} hover:text-[#e8e9ee]`}>{t.tabs[1]} →</button>
          </div>
          {t.masters.map((name, m) => (
            <div key={name} className="mt-3">
              <div className="flex flex-wrap justify-between gap-2 text-xs"><span>{name}</span><span className={muted}>{t.loadOf(SLOTS.filter((_, s) => taken(m, s)).length, SLOTS.length)}</span></div>
              <div className="mt-1.5 grid grid-cols-5 gap-1">
                {SLOTS.map((s, i) => (
                  <span key={s} title={s} className={`h-7 rounded-md ${owner(m, i) ? "bg-[#7c8cff]" : other(m, i) ? "bg-white/20" : isBlocked(m, i) ? "bg-[#ff8a5c]/40" : "border border-dashed border-white/15"}`} />
                ))}
              </div>
              <div className={`mt-1 grid grid-cols-5 gap-1 text-center text-[10px] ${muted}`}>{SLOTS.map((s) => <span key={s}>{s}</span>)}</div>
            </div>
          ))}
        </section>
        <section aria-label={t.ov.byCh} className={panel}>
          <h2 className="font-semibold">{t.ov.byCh}</h2>
          <ul className="mt-3 grid gap-2.5">
            {CHS.map((ch, i) => (
              <li key={ch} className="grid grid-cols-[84px_minmax(0,1fr)_auto] items-center gap-2 text-xs">
                <span className={`truncate ${muted}`}>{t.channels[ch]}</span>
                <span className="h-6 rounded-md bg-white/[0.04]"><span className={`block h-full rounded-md ${CH[ch][1]}`} style={{ width: `${(chCount[i] / chMax) * 100}%` }} /></span>
                <span className="w-4 text-right font-semibold">{chCount[i]}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );

  return (
    <div className="flex min-h-svh flex-col bg-[#0b0c10] text-[#e8e9ee]">
      <div className="flex flex-wrap items-center gap-3 bg-[#7c8cff] px-4 py-2 text-sm text-[#0b0c10] sm:px-6">
        <span className="font-medium">{t.demoBar} · {t.brand}</span>
        <button type="button" onClick={incoming} className="h-10 rounded-full bg-[#0b0c10] px-4 text-sm font-semibold text-white">{t.newConv}</button>
        <Link href="/cases" className="ml-auto inline-flex min-h-10 items-center underline-offset-4 hover:underline">← {t.site}</Link>
      </div>

      <nav aria-label={t.brand} className="flex gap-1 flex-wrap border-b border-white/[0.07] bg-[#111319] px-4 py-2 sm:px-6">
        {t.tabs.map((n, i) => (
          <button key={n} type="button" aria-current={tab === i ? "page" : undefined} onClick={() => setTab(i)} className={`h-10 shrink-0 rounded-lg px-3.5 text-sm font-medium transition-colors ${tab === i ? "bg-[#7c8cff]/15 text-[#a5b0ff]" : `${muted} hover:text-[#e8e9ee]`}`}>
            {n}{i === 0 && counts[1] > 0 && <span className="ml-1.5 rounded-full bg-[#ff8a5c]/15 px-1.5 text-[11px] text-[#ff8a5c]">{counts[1]}</span>}
          </button>
        ))}
      </nav>

      {tab === 0 && overview}

      {tab === 1 && (
        <main className={page}>
          <h1 className="text-lg font-semibold">{t.schedTitle}</h1>
          <p className={`mt-1 max-w-2xl text-sm ${muted}`}>{t.schedHint}</p>
          <div className="mt-5 grid gap-4">
            {t.masters.map((name, m) => {
              const busyCount = SLOTS.filter((_, s) => taken(m, s)).length;
              return (
                <section key={name} aria-label={name} className={box}>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-semibold">{name}</h2>
                    <span className={`text-xs ${muted}`}>{t.loadOf(busyCount, SLOTS.length)}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {SLOTS.map((s, i) => {
                      const c = owner(m, i);
                      const cell = "flex min-h-16 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left text-xs";
                      if (c) return (
                        <button key={s} type="button" onClick={() => openConv(c.id)} className={`${cell} border-[#7c8cff] bg-[#7c8cff]/15 hover:bg-[#7c8cff]/25`}>
                          <span className="font-semibold">{s}</span>
                          <span className="w-full truncate text-[#a5b0ff]">{c.name}</span>
                          <span className={`w-full truncate ${muted}`}>{t.services[c.order!.service][0]}</span>
                        </button>
                      );
                      if (other(m, i)) return (
                        <div key={s} className={`${cell} border-white/[0.05] bg-white/[0.03] ${muted}`}>
                          <span className="font-semibold">{s}</span>
                          <span>{t.cell.other}</span>
                        </div>
                      );
                      const off = isBlocked(m, i);
                      return (
                        <button key={s} type="button" aria-pressed={off} onClick={() => toggleBlock(m, i)} className={`${cell} ${off ? "border-[#ff8a5c]/40 bg-[#ff8a5c]/10 text-[#ff8a5c]" : "border-dashed border-white/15 hover:border-white/40"}`}>
                          <span className="font-semibold">{s}</span>
                          <span>{off ? t.cell.blocked : t.cell.free}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </main>
      )}

      {tab === 2 && (
        <main className={`${page} grid content-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]`}>
          <section aria-label={t.tabs[2]} className="min-w-0">
            <label className="sr-only" htmlFor="kl-search">{t.search}</label>
            <input id="kl-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} className={field} />
            <div className="mt-3 flex gap-1.5 flex-wrap">
              {(["all", ...CHS] as const).map((ch) => (
                <button key={ch} type="button" aria-pressed={chFilter === ch} onClick={() => setChFilter(ch)} className={pill}>{ch === "all" ? t.all : t.channels[ch]}</button>
              ))}
            </div>
            <ul className="mt-3 overflow-hidden rounded-xl border border-white/[0.07] bg-[#111319]">
              {clients.length === 0 && <li className={`px-4 py-6 text-sm ${muted}`}>{t.nothing}</li>}
              {clients.map((c) => (
                <li key={c.id}>
                  <button type="button" aria-pressed={c.id === clientSel} onClick={() => setClientSel(c.id)} className="flex w-full items-center gap-2.5 border-b border-white/[0.07] px-4 py-3 text-left transition-colors last:border-0 hover:bg-white/[0.03] aria-pressed:bg-[#7c8cff]/[0.08]">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-[9px] text-xs font-bold ${CH[c.ch][1]}`}>{CH[c.ch][0]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      <span className={`block truncate text-xs ${muted}`}>{t.channels[c.ch]} · {t.tags[c.status]}</span>
                    </span>
                    {c.order && <span className="shrink-0 text-sm font-semibold">${c.order.price}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label={client?.name ?? t.tabs[2]} aria-live="polite" className={`${box} content-start`}>
            {client ? (
              <div className="grid gap-4">
                <div className="flex items-center gap-3">
                  <span className={`grid size-10 shrink-0 place-items-center rounded-[10px] text-sm font-bold ${CH[client.ch][1]}`}>{CH[client.ch][0]}</span>
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{client.name}</h2>
                    <p className={`text-xs ${muted}`}>{t.channels[client.ch]} · {client.at}</p>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-white/[0.04] p-3"><dt className={muted}>{t.msgs}</dt><dd className="mt-1 text-lg font-semibold">{client.msgs.filter((m) => m.from !== "log").length}</dd></div>
                  <div className="rounded-lg bg-white/[0.04] p-3"><dt className={muted}>{t.paid}</dt><dd className="mt-1 text-lg font-semibold">${client.order?.price ?? 0}</dd></div>
                </dl>
                {client.order ? (
                  <dl className="grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-xs">
                    {[t.services[client.order.service][0], `${t.tomorrow}, ${SLOTS[client.order.slot]}`, t.masters[client.order.master], `$${client.order.price}`].map((v, i) => (
                      <div key={i} className="contents"><dt className={muted}>{t.fields[i]}</dt><dd>{v}</dd></div>
                    ))}
                  </dl>
                ) : (
                  <p className={`text-xs ${muted}`}>{t.noOrder}</p>
                )}
                <div>
                  <p className={`text-xs ${muted}`}>{t.lastMsg}</p>
                  <p className="mt-1 text-sm">{[...client.msgs].reverse().find((m) => m.from !== "log")?.text}</p>
                </div>
                <label className="grid gap-1.5 text-xs">
                  <span className={muted}>{t.note}</span>
                  <textarea value={client.note ?? ""} onChange={(e) => patch(client.id, (c) => ({ ...c, note: e.target.value }))} placeholder={t.notePh} rows={3} className="rounded-[10px] border border-white/10 bg-white/[0.04] p-3 text-sm outline-none placeholder:text-[#8b8fa0] focus:border-[#7c8cff]" />
                </label>
                <button type="button" onClick={() => openConv(client.id)} className={btn}>{t.openChat}</button>
              </div>
            ) : (
              <p className={`text-sm ${muted}`}>{t.pickClient}</p>
            )}
          </section>
        </main>
      )}

      {tab === 3 && (
        <main className={page}>
          <h1 className="text-lg font-semibold">{t.tabs[3]}</h1>
          <p className={`mt-1 max-w-2xl text-sm ${muted}`}>{t.priceHint}</p>
          <div className="mt-5 grid gap-3">
            {t.services.map(([name], i) => {
              const mine = orders.filter((c) => c.order!.service === i);
              const stale = mine.some((c) => c.order!.price !== prices[i]);
              return (
                <section key={name} aria-label={name} className={box}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold">{name}</h2>
                      <p className={`text-xs ${muted}`}>{t.ordersTomorrow(mine.length, mine.reduce((s, c) => s + c.order!.price, 0))}</p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <span className="sr-only">{name}</span>
                      <span aria-hidden="true">$</span>
                      <input type="number" inputMode="numeric" min={0} max={9999} value={prices[i]} onChange={(e) => save({ prices: prices.map((p, k) => (k === i ? Math.max(0, Math.min(9999, Math.round(+e.target.value) || 0)) : p)) })} className={`${field} w-24`} />
                    </label>
                  </div>
                  <p className={`mt-3 rounded-[10px] bg-[#7c8cff]/10 px-3 py-2 text-[13px] text-[#c9cfff]`}><span className={`mr-1 text-xs ${muted}`}>{t.priceSay}:</span>{t.scripts.find((s) => s.service === i)!.offer(prices[i])}</p>
                  {stale && (
                    <button type="button" onClick={() => saveConvs(convs.map((c) => (c.order?.service === i ? { ...c, order: { ...c.order, price: prices[i] } } : c)))} className={`${ghost} mt-3`}>{t.apply}</button>
                  )}
                </section>
              );
            })}
            <div className={`${box} flex items-center justify-between`}>
              <span className={muted}>{t.totalTomorrow}</span>
              <span className="text-xl font-semibold">${orders.reduce((s, c) => s + c.order!.price, 0)}</span>
            </div>
          </div>
        </main>
      )}

      {tab === 4 && (
        <main className={`${page} grid content-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]`}>
          <section aria-label={t.agentTitle} className={`${box} grid content-start gap-4`}>
            <h1 className="text-lg font-semibold">{t.agentTitle}</h1>
            <label className="grid gap-1.5 text-sm">
              <span className={muted}>{t.greeting}</span>
              <input value={agent.greeting} maxLength={120} onChange={(e) => save({ agent: { ...agent, greeting: e.target.value } })} className={field} />
            </label>
            {t.toggles.map(([k, label, hint]) => (
              <div key={k} className="flex items-center justify-between gap-4 border-t border-white/[0.07] pt-4">
                <span className="min-w-0">
                  <span id={`kl-${k}`} className="block text-sm font-medium">{label}</span>
                  <span className={`block text-xs ${muted}`}>{hint}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!!agent[k]}
                  aria-labelledby={`kl-${k}`}
                  onClick={() => save({ agent: { ...agent, [k]: !agent[k] } })}
                  className="flex h-10 w-16 shrink-0 items-center rounded-full bg-white/10 p-1 transition-colors aria-checked:bg-[#7c8cff]"
                >
                  <span className={`block size-8 rounded-full bg-white transition-transform ${agent[k] ? "translate-x-6" : ""}`} />
                </button>
              </div>
            ))}
          </section>
          <section aria-label={t.preview} aria-live="polite" className={`${box} flex flex-col gap-3`}>
            <h2 className="font-semibold">{t.preview}</h2>
            <p className="max-w-[85%] self-start rounded-2xl rounded-bl-md border border-white/[0.07] bg-[#0e1015] px-3.5 py-2.5 text-[13px]">{t.previewAsk}</p>
            <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-[#7c8cff] px-3.5 py-2.5 text-[13px] text-[#0b0c10]">{firstReply(0)}</p>
            {!agent.autoBook && <p className={`self-end rounded-[10px] border border-white/[0.07] bg-[#0e1015] px-3 py-2 font-mono text-[11px] ${muted}`}>→ {t.log.handoff}</p>}
            <p className="max-w-[85%] self-start rounded-2xl rounded-bl-md border border-white/[0.07] bg-[#0e1015] px-3.5 py-2.5 text-[13px]">{t.pickReply(SLOTS[3])}</p>
            <p className={`max-w-[85%] self-end rounded-2xl rounded-br-md px-3.5 py-2.5 text-[13px] text-[#0b0c10] ${agent.autoBook ? "bg-[#7c8cff]" : "bg-white"}`}>{bookedText(SLOTS[3], t.masters[1])}</p>
          </section>
        </main>
      )}

      <footer className={`flex flex-wrap items-center gap-4 border-t border-white/[0.07] px-4 py-5 text-sm sm:px-6 ${muted}`}>
        <p className="mr-auto max-w-md">{t.demo}</p>
        <button
          type="button"
          onClick={() => { localStorage.removeItem(key); setDb(fresh(lang)); setSel("c2"); setMobileOpen(false); setFilter(0); setQuery(""); setChFilter("all"); setClientSel(null); setDraft(""); }}
          className="h-11 rounded-full border border-white/15 px-4 hover:border-white/40"
        >
          {t.reset}
        </button>
      </footer>
    </div>
  );
}
