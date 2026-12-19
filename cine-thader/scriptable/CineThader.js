// Cine Thader — widget para Scriptable (iPhone/iPad).
// Muestra los estrenos y horarios de Neocine Thader (Murcia), leídos de su web pública.
// Instalación: crea un script nuevo en Scriptable, pega este código, y añade un widget
// "Scriptable" a la pantalla de inicio eligiendo este script en "Script".

const URL = "https://www.neocine.es/cine/9/circuito-neocine---thader";
const SITE = "https://www.neocine.es/";
const BG = Color.dynamic(new Color("#FFC79B"), new Color("#3C1E01"));
const INK = Color.dynamic(new Color("#321800"), new Color("#FEEFE3"));
const GRAY = Color.dynamic(new Color("#321800", 0.75), new Color("#FEEFE3", 0.72));
const ACCENT = Color.dynamic(new Color("#6B3900"), new Color("#FFB578"));

const SMALL_WORDS = new Set(["de", "del", "la", "las", "el", "los", "en", "y", "a", "al", "un", "una", "con", "por"]);
function nice(s) {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim().toLowerCase()
    .split(" ").map((w, i, all) => /^\((vose|vos|3d|vo|imax)\)$/.test(w) ? w.toUpperCase()
      : i && SMALL_WORDS.has(w) && !/:$/.test(all[i - 1]) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

// Minutos desde medianoche; un pase antes de las 5:00 cuenta como madrugada del mismo día de cine.
function toMin(hm) { const [h, m] = hm.split(":").map(Number); const v = h * 60 + m; return v < 300 ? v + 1440 : v; }

// La página trae 5 días: un <option> con la fecha y un bloque por día con cada película.
function parse(html) {
  const dates = [...html.matchAll(/value="div_fechas_(\d+)"[^>]*>\s*Fecha:\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/g)]
    .map(m => ({ k: m[1], key: `${m[4]}-${m[3].padStart(2, "0")}-${m[2].padStart(2, "0")}` }));
  if (!dates.length) throw new Error("La web de Neocine no trae fechas (¿ha cambiado su diseño?)");
  return dates.map(({ k, key }) => {
    const block = (html.split(`id="div_fechas_${k}"`)[1] || "").split('id="div_fechas_')[0];
    const films = block.split(/<div\s+class="col-md-2 col-xs-6">/).slice(1).map(c => {
      c = c.split("</p>")[0];
      const h = c.match(/<h3>\s*<a href="([^"]+)">([^<]+)<\/a>/);
      if (!h) return null;
      return { title: nice(h[2]), url: /^a\/\d+\/[a-z0-9-]+$/.test(h[1]) ? SITE + h[1] : URL, e: c.includes("bndestreno"),
        times: [...c.matchAll(/>\s*(\d{1,2}:\d{2})\s*<\/a>/g)].map(m => m[1]) };
    }).filter(Boolean);
    return { key, films };
  });
}

// Día de cine actual y minutos, en hora de Madrid.
function madridNow() {
  const p = {};
  for (const { type, value } of new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date())) p[type] = value;
  let min = +p.hour * 60 + +p.minute, d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  if (min < 300) { min += 1440; d = new Date(d.getTime() - 86400000); }
  return { key: d.toISOString().slice(0, 10), min };
}

async function load() {
  const fm = FileManager.local(), cache = fm.joinPath(fm.cacheDirectory(), "cine-thader.json");
  try {
    const html = await new Request(URL).loadString();
    const days = parse(html);
    fm.writeString(cache, JSON.stringify(days));
    return { days, stale: false };
  } catch (e) {
    if (fm.fileExists(cache)) return { days: JSON.parse(fm.readString(cache)), stale: true };
    throw e;
  }
}

// Hoy (o mañana si ya no quedan pases): estrenos primero; quitados los pases ya empezados.
function pick(days) {
  const now = madridNow();
  const shape = (day, today) => day.films.map(f => ({ ...f, times: today ? f.times.filter(t => toMin(t) > now.min) : f.times }))
    .filter(f => f.times.length).sort((a, b) => (b.e - a.e) || (toMin(a.times[0]) - toMin(b.times[0])));
  const future = days.filter(d => d.key >= now.key);
  for (const d of future) { const films = shape(d, d.key === now.key); if (films.length) return { label: d.key === now.key ? "Hoy" : "Mañana", films, key: d.key }; }
  return { label: "", films: [], key: "" };
}

function text(stack, s, size, weight, color, lines = 1) {
  const t = stack.addText(s);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "semibold" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.lineLimit = lines; t.minimumScaleFactor = 0.8;
  return t;
}

async function build() {
  const w = new ListWidget();
  w.backgroundColor = BG; w.url = URL;
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000);
  const fam = config.widgetFamily || "large";
  let data;
  try { data = await load(); } catch (e) { text(w, "Cine Thader", 15, "semibold", INK); w.addSpacer(4); text(w, "Sin conexión con Neocine", 13, "regular", GRAY, 2); return w; }
  const view = pick(data.days), premieres = view.films.filter(f => f.e).length;
  if (!view.films.length) { text(w, "Cine Thader", 15, "semibold", INK); w.addSpacer(); text(w, "Sin pases publicados", 15, "bold", INK, 2); return w; }

  if (fam === "small") {
    const f = view.films[0];
    w.url = f.url;
    text(w, (f.e ? "Estreno" : "Próximo pase") + (view.label === "Hoy" ? "" : " · mañana"), 13, "regular", GRAY);
    text(w, f.times[0], 34, "bold", ACCENT);
    w.addSpacer();
    text(w, f.title, 13, "semibold", INK, 3);
    return w;
  }

  const head = w.addStack(); head.centerAlignContent();
  text(head, `${premieres} ${premieres === 1 ? "estreno" : "estrenos"} · ${view.label.toLowerCase()}`, fam === "medium" ? 15 : 20, "bold", INK);
  head.addSpacer();
  text(head, "Thader" + (data.stale ? " ·⚠︎" : ""), 13, "regular", GRAY);
  w.addSpacer(8);

  const n = fam === "medium" ? 3 : fam === "large" ? 7 : 12;
  for (const f of view.films.slice(0, n)) {
    const row = w.addStack(); row.centerAlignContent(); row.url = f.url;
    const stub = row.addStack(); stub.size = new Size(54, 26); stub.cornerRadius = 8; stub.backgroundColor = ACCENT; stub.centerAlignContent();
    stub.addSpacer(); text(stub, f.times[0], 13, "bold", BG); stub.addSpacer();
    row.addSpacer(8);
    const col = row.addStack(); col.layoutVertically();
    text(col, f.title, 13, "semibold", INK);
    if (fam !== "medium") text(col, (f.e ? "Estreno · " : "") + (f.times.length > 1 ? "Luego " + f.times.slice(1, 6).join("  ") : "Último pase"), 12, f.e ? "semibold" : "regular", f.e ? ACCENT : GRAY);
    w.addSpacer(fam === "medium" ? 4 : 6);
  }
  w.addSpacer();
  return w;
}

const widget = await build();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();
Script.complete();
