// Neocine Thader (Murcia): estrenos y horarios, leídos de la página pública del cine.
const URL = "https://www.neocine.es/cine/9/circuito-neocine---thader", SITE = "https://www.neocine.es/", ZONE = "Europe/Madrid", LOC = "es-ES";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    tile: (name, o = {}) => Icon(name, { font: 20, color: accent, width: 36, height: 36, background: well, cornerRadius: 12, ...o }),
    hero: (label, value, font = 34, o = {}) => VStack({ align: "leading", spacing: 2 }, t(label, 15, "regular", { color: gray }), t(value, font, "bold", { contentTransition: "numericText", accentable: true, ...o })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));

const { ground, well, ink, gray, muted, accent, t, second, hero, tile, round, root } = system({ ground: { light: "#FFC79B", dark: "#3C1E01" }, well: { light: "#FFB06E", dark: "#512A01" }, ink: { light: "#321800", dark: "#FEEFE3" }, gray: { light: "#321800BF", dark: "#FEEFE3B8" }, accent: { light: "#6B3900", dark: "#FFB578" }, muted: { light: "#321800B8", dark: "#FEEFE39E" } });

// La hora de Madrid en este momento: el día del cine y los minutos desde medianoche. Un pase antes de las 5:00 cuenta como madrugada del mismo día.
const madrid = now => { const p = {}; for (const { type, value } of formatOf("en-US", { timeZone: ZONE, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(now))) p[type] = +value;
  const day = dayAt(p.year, p.month, p.day), min = p.hour * 60 + p.minute, wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return { day: min < 300 ? day - 1 : day, min: min < 300 ? min + 1440 : min, shift: Math.round((wall - now) / 60000) * 60000 }; };
const toMin = hm => { const [h, m] = hm.split(":").map(Number); const v = h * 60 + m; return v < 300 ? v + 1440 : v; };
// El momento real de un minuto del día de cine, en ms.
const atOf = (m, day, min) => day * DAY + min * 60000 - m.shift;
const SMALL = new Set(["de", "del", "la", "las", "el", "los", "en", "y", "a", "al", "un", "una", "con", "por"]);
const nice = s => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim().toLowerCase()
  .split(" ").map((w, i, all) => (/^\((vose|vos|3d|vo|imax)\)$/.test(w) ? w.toUpperCase() : i && SMALL.has(w) && !/:$/.test(all[i - 1]) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");

// La página trae 5 días: un <option> con la fecha y un bloque por día; en cada bloque, cada película con su marca de estreno y sus horas.
const parse = html => {
  const dates = [...html.matchAll(/value="div_fechas_(\d+)"[^>]*>\s*Fecha:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/g)].map(m => ({ k: m[1], d: dayAt(+m[4], +m[3], +m[2]) }));
  if (!dates.length) throw new Error("La cartelera de Thader vino sin fechas");
  return dates.map(({ k, d }) => { const block = (html.split('id="div_fechas_' + k + '"')[1] || "").split('id="div_fechas_')[0];
    const f = block.split(/<div\s+class="col-md-2 col-xs-6">/).slice(1).map(c => { c = c.split("</p>")[0]; const h = c.match(/<h3>\s*<a href="([^"]+)">([^<]+)<\/a>/);
      return h ? [nice(h[2]), /^a\/\d+\/[a-z0-9-]+$/.test(h[1]) ? h[1] : "", c.includes("bndestreno") ? 1 : 0, [...c.matchAll(/>\s*(\d{1,2}:\d{2})\s*<\/a>/g)].map(m => m[1]).join(" ")] : null; }).filter(Boolean);
    return { d, f }; }); };

// Las películas de un día: estrenos primero, luego el resto; las que ya no tienen pase hoy, al final.
const filmsOf = (entry, isToday, nowMin) => entry.f.map(([title, path, e, list]) => { const times = list ? list.split(" ").filter(x => !isToday || toMin(x) > nowMin) : [];
  return { title, url: path ? SITE + path : URL, e: !!e, times }; }).sort((a, b) => (!a.times.length - !b.times.length) || (b.e - a.e));
const view = ctx => { const s = ctx.state, m = madrid(ctx.now), days = s.days.filter(x => x.d >= m.day);
  const has = x => x && filmsOf(x, x.d === m.day, m.min).some(f => f.times.length);
  const first = days.length && days[0].d === m.day && !has(days[0]) && days.length > 1 ? 1 : 0, i = Math.min(first + (s.off || 0), Math.max(days.length - 1, 0)), entry = days[i];
  return { m, days, i, first, entry, films: entry ? filmsOf(entry, entry.d === m.day, m.min) : [] }; };
// Las horas como en la cartelera, sin "p. m.": en 12 h, 8:30 en lugar de 20:30.
const clockOf = ctx => hm => { const [h, mm] = hm.split(":").map(Number); return (ctx.units.hours === 12 ? (h % 12 || 12) : String(h).padStart(2, "0")) + ":" + String(mm).padStart(2, "0"); };
const dayWord = v => !v.entry ? "" : v.entry.d === v.m.day ? "hoy" : v.entry.d === v.m.day + 1 ? "mañana" : sayDay(v.entry.d, LOC, { weekday: "short", day: "numeric" });
const count = (n, one, many) => n + " " + (n === 1 ? one : many);
// La próxima sesión de estreno de hoy, para la pantalla bloqueada.
const nextPremiere = ctx => view(ctx).films.filter(f => f.e && f.times.length).sort((a, b) => toMin(a.times[0]) - toMin(b.times[0]))[0] || null;

widget = {
  layout: 2,
  initialState: { days: [], at: 0, off: 0 }, refreshMinutes: 120,
  leftOut: { small: ["prev", "next", "refresh"], medium: ["prev", "next"] },
  async load(ctx) {
    const r = await fetch(URL);
    if (!r.ok) throw new Error("HTTP " + r.status + " for cartelera Thader: " + (await r.text()).slice(0, 200));
    ctx.state.days = parse(await r.text()); ctx.state.at = ctx.now; ctx.state.off = 0;
  },
  // Un dibujo nuevo cuando pasa cada sesión de hoy (cada 15 min como mucho), y al cambiar de día de cine (5:00 en Murcia).
  timeline(ctx) { const v = view(ctx), m = v.m, out = []; let last = -99;
    out.push(atOf(m, m.day, 300) + 60000);
    for (let k = 0; k <= 4; k++) { const entry = ctx.state.days.find(x => x.d === m.day + k); last = -99;
      const mins = entry ? [...new Set(filmsOf(entry, k === 0, m.min).flatMap(f => f.times).map(toMin))].sort((a, b) => a - b) : [];
      for (const x of mins) if (x - last >= (k ? 30 : 15) && out.length < 55) { out.push(atOf(m, m.day + k, x) + 60000); last = x; }
      out.push(atOf(m, m.day + k + 1, 300) + 60000); }
    return [...new Set(out)].filter(x => x > ctx.now).sort((a, b) => a - b).map(at => ({ at, state: {} })); },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
    async prev(ctx) { ctx.state.off = Math.max(0, (ctx.state.off || 0) - 1); },
    async next(ctx) { const v = view(ctx); if (v.i < v.days.length - 1) ctx.state.off = (ctx.state.off || 0) + 1; },
  },
  lockScreen: {
    circular: ctx => { const f = nextPremiere(ctx); return VStack({ spacing: 0 }, Icon("ticket", { font: 17, style: "fill", label: "Estreno en Thader" }), Text(f ? clockOf(ctx)(f.times[0]) : "—", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const f = nextPremiere(ctx);
      return VStack({ align: "leading", spacing: 0, ...LEFT }, Text(f ? "Estreno · " + clockOf(ctx)(f.times[0]) : "Neocine Thader", { font: 15, weight: "semibold", lineLimit: 1, minScale: 0.6 }),
        Text(f ? f.title : "Sin estrenos hoy", { font: 15, lineLimit: 2 })); },
    inline: ctx => { const f = nextPremiere(ctx); return Text(f ? "Estreno " + clockOf(ctx)(f.times[0]) + " Thader" : "Thader: sin estrenos", { lineLimit: 1, minScale: 0.6 }); },
  },
  extraWide: ctx => widget.render(ctx),
  render(ctx) {
    const fam = ctx.family, s = ctx.state, v = view(ctx), clock = clockOf(ctx);
    const premieres = v.films.filter(f => f.e).length, refresh = side => round("arrow-clockwise", "Actualizar", "refresh", {}, { frameAlign: side });
    if (!v.entry || !v.films.length) { const [icon, big, note] = !s.at ? ["ticket", "Cargando", "Cartelera de Thader"] : ["film-slate", "Sin pases", fam === "small" ? "Thader" : "Thader no ha publicado sesiones"];
      return VStack({ ...root, align: "leading", spacing: 2 }, HStack({ align: "top", maxWidth: "infinity" }, tile(icon, { style: "duotone", fill: well }), Spacer(), fam === "small" ? null : refresh("topTrailing")), Spacer(),
        t(note, 15, "regular", { color: gray, lineLimit: 2 }), t(big, fam === "small" ? 17 : 28, "bold")); }
    // El talón de la entrada: la próxima hora, y "Estreno" debajo si lo es.
    const stub = (f, font = 13, w = 64, h = 40) => VStack({ spacing: 4, width: w, height: h, background: f.times.length ? accent : { color: ink, opacity: 0.15 }, cornerRadius: 10 },
      t(f.times.length ? clock(f.times[0]) : "—", font, "bold", { color: f.times.length ? ground : gray, monospacedDigit: true }), f.e ? t("Estreno", 13, "regular", { color: f.times.length ? ground : gray }) : null);
    const more = f => !f.times.length ? "Sin más pases hoy" : f.times.length === 1 ? "Último pase" : "Luego " + f.times.slice(1, 6).map(clock).join("  ");
    const row = (f, h, withTimes) => Link(f.url, HStack({ spacing: 12, height: h, ...LEFT }, stub(f, 13, 64, withTimes ? 40 : 36),
      VStack({ align: "leading", spacing: 4, ...LEFT }, t(f.title, 13, "semibold", { lineLimit: 2, ...LEFT }), withTimes ? t(more(f), 13, "regular", { color: gray, ...LEFT }) : null)));
    const head = count(premieres, "estreno", "estrenos"), films = count(v.films.length, "película", "películas");
    // En small, el talón es una línea: la hora y "Estreno" sobre el color de la entrada.
    // En small, solo el próximo pase: de estreno si lo hay, si no de cualquier película.
    if (fam === "small") { const live = v.films.filter(f => f.times.length), pool = live.some(f => f.e) ? live.filter(f => f.e) : live, f = pool.sort((a, b) => toMin(a.times[0]) - toMin(b.times[0]))[0];
      return VStack({ ...root, align: "leading", spacing: 4 }, t((f && f.e ? "Estreno" : "Próximo pase") + (v.entry.d === v.m.day ? "" : " · " + dayWord(v)), 13, "regular", { color: gray, minScale: 0.6 }),
        t(f ? clock(f.times[0]) : "—", 34, "bold", { color: accent, accentable: true }), Spacer({ minLength: 0 }), t(f ? f.title : "Sin más pases", 13, "semibold", { lineLimit: 3, minScale: 0.6, ...LEFT })); }
    if (fam === "medium") return ZStack({ ...root, align: "topTrailing" },
      List({ id: "films", spacing: 0 }, Header({ height: 32, padding: { trailing: 32 } }, t(head + " · " + dayWord(v), 15, "semibold", { ...LEFT, minScale: 0.8 })), v.films.map(f => row(f, Math.floor((ctx.height - 72) / 2), false))),
      HStack({ height: 32 }, refresh("trailing")));
    const nav = HStack({ spacing: 8 }, round("caret-left", "Día anterior", "prev", {}, { hidden: v.i <= v.first }), round("caret-right", "Día siguiente", "next", {}, { hidden: v.i >= v.days.length - 1 }), fam === "extraWide" ? null : refresh("trailing"));
    const top = HStack({ align: "center", spacing: 8, maxWidth: "infinity" }, t(head, 28, "bold", { accentable: true, ...LEFT }), nav);
    const list = (n, h, pad = 0) => List({ id: "films", spacing: 0 }, Header({ height: 32, padding: { trailing: pad } }, t(dayWord(v).replace(/^./, c => c.toUpperCase()) + " en Neocine Thader", 15, "semibold", { color: gray, minScale: 0.8, ...LEFT })), v.films.map(f => row(f, h, true)));
    // Pases por hora del día, de toda la cartelera.
    const hours = Array.from({ length: 8 }, (_, i) => 16 + i), perHour = hours.map(hh => ({ x: String(hh), y: v.films.reduce((n, f) => n + f.times.filter(x => Math.floor(toMin(x) / 60) % 24 === hh % 24 || (hh === 23 && toMin(x) >= 1380)).length, 0) }));
    const chart = VStack({ align: "leading", spacing: 8, ...FULL }, t("Pases por hora", 15, "regular", { color: gray }), Chart({ type: "bar", data: perHour, color: accent, barRadius: 4, yAxis: false, maxHeight: "infinity" }));
    if (fam === "large") return VStack({ ...root, align: "leading", spacing: 8 }, top, list(4, Math.floor((ctx.height - 40 - 34 - 8 - 40) / 4)));
    if (fam === "extraLarge") return VStack({ ...root, align: "leading", spacing: 16 }, top, VStack({ height: 40 + 5 * 59 }, list(5, 59)), chart);
    const col = Math.floor((ctx.width - 40 - 32) / 2);
    return HStack({ ...root, align: "top", spacing: 32 }, VStack({ align: "leading", spacing: 16, width: col, maxHeight: "infinity" }, top, chart),
      ZStack({ align: "topTrailing", width: col, maxHeight: "infinity" }, list(4, Math.floor((ctx.height - 40 - 40) / 4), 32), HStack({ height: 32 }, refresh("trailing"))));
  },
};
