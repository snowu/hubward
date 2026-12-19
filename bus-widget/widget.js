// Starts with stop 1547 as an example: remove it and add your own.
// Next buses at a few EMT Madrid stops, from Hubward's worker. The worker only
// has times for stops that one of your Hubward alerts is polling right now.
const API = "https://emt-arrivals.zancato-t.workers.dev/boards?stops=";
const MAX_STOPS = 4, FAR = 86400, STALE = 15 * 60000;
const M = Modifier, { Normal, SemiBold, Bold } = FontWeight, middle = Alignment.CenterVertically, gap = Arrangement.spacedBy;
const K = { ground: ColorProvider("#6B2AA0", "#451B69"), ink: ColorProvider("#FFFFFF", "#FFFFFF"), soft: ColorProvider("#DED0EA", "#CBC0D5"), muted: ColorProvider("#DACAE7", "#B8A8C6"), box: ColorProvider("#571F84", "#331150"), accent: ColorProvider("#FFC9E1", "#FFC9E1"), onAccent: ColorProvider("#451B69", "#451B69") };
// SYSTEM.
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const well = (K, m, ...kids) => Column(m.background(K.box, RoundedCornerShape(16)).padding({ horizontal: 14, vertical: 12 }), ...kids);
const disc = (icon, says, onClick, fill, ink, m = M, size = 40, enabled = true) => FilledIconButton(m.size(size), { onClick, enabled, colors: IconButtonDefaults.filledIconButtonColors({ containerColor: fill, contentColor: ink }) }, Icon(icon, M.size(20), { bold: true, contentDescription: says }));
const fits = (room, pitch, ctx) => Math.max(1, Math.floor(room / (pitch * Math.min(ctx.fontScale, 1.2)) + (ctx.fontScale > 1 ? 0.15 : 0)));

// DATA. A board's seconds are as of its fetchedAt: each bus gets the instant it is due.
const busesOf = (board, now) => {
  if (!board || now - board.fetchedAt > STALE) return null;
  return board.arrivals.filter(b => b.seconds < FAR).map(b => ({ ...b, at: board.fetchedAt + b.seconds * 1000 })).filter(b => b.at > now);
};
const place = d => (d ? d.charAt(0) + d.slice(1).toLowerCase() : "");

async function reload(ctx) {
  try { await widget.load(ctx); ctx.state.failed = 0; } catch (e) { ctx.state.failed = (ctx.state.failed || 0) + 1; }
}

widget = {
  initialState: { stops: ["1547"], boards: {}, failed: 0 },
  refreshMinutes: 5,
  leftOut: { small: ["refresh"], tall: ["refresh"], wide: ["refresh"] },
  async load(ctx) {
    if (!ctx.state.stops.length) { ctx.state.boards = {}; return; }
    const r = await fetch(API + ctx.state.stops.join(","));
    if (!r.ok) throw new Error("Status " + r.status);
    const j = await r.json();
    if (!j || typeof j.boards !== "object" || j.boards === null) throw new Error("Unexpected reply");
    const boards = {};
    for (const id of ctx.state.stops) {
      const b = j.boards[id];
      boards[id] = b && Array.isArray(b.arrivals) && b.fetchedAt > 0
        ? { fetchedAt: b.fetchedAt, arrivals: b.arrivals.slice(0, 6).map(a => ({ line: String(a.line ?? ""), destination: String(a.destination ?? ""), seconds: +a.seconds, metres: a.metres == null ? null : +a.metres })) }
        : null;
    }
    ctx.state.boards = boards;
  },
  actions: {
    async add(ctx, a) {
      const id = String(a?.text ?? "").trim().replace(/^0+(?=\d)/, "");
      if (!/^\d{1,5}$/.test(id)) throw new Error("Type a stop number, like 1547");
      if (ctx.state.stops.includes(id)) return;
      if (ctx.state.stops.length >= MAX_STOPS) throw new Error("Up to 4 stops");
      ctx.state.stops = [...ctx.state.stops, id];
      await reload(ctx);
    },
    remove(ctx, a) {
      ctx.state.stops = ctx.state.stops.filter(s => s !== a.id);
      const { [a.id]: gone, ...rest } = ctx.state.boards;
      ctx.state.boards = rest;
    },
    async refresh(ctx) { await reload(ctx); },
  },
  // A new picture as each bus comes (it leaves the list) and when the times go stale.
  timeline(ctx) {
    const ats = new Set();
    for (const board of Object.values(ctx.state.boards)) {
      if (!board) continue;
      ats.add(board.fetchedAt + STALE + 1000);
      for (const b of busesOf(board, ctx.now) ?? []) ats.add(b.at + 1000);
    }
    return [...ats].filter(at => at > ctx.now).sort((a, b) => a - b).slice(0, 40).map(at => ({ at, state: {} }));
  },
  render(ctx) {
    const E = edge(ctx), W = ctx.width, H = ctx.height, small = ctx.size === "small", narrow = W < 250, flat = H < 160 && !narrow, high = H >= 280, large = W >= 320 && high, side = W >= 330 && !high && !flat;
    const stops = ctx.state.stops, full = stops.length >= MAX_STOPS, per = stops.length >= 4 ? 2 : 3;
    const lists = stops.map(id => ({ id, buses: busesOf(ctx.state.boards[id], ctx.now) }));
    const next = lists.flatMap(l => (l.buses ?? []).map(b => ({ ...b, stop: l.id }))).sort((a, b) => a.at - b.at)[0];
    const root = x => Surface({ color: K.ground, contentColor: K.ink }, x);
    const add = disc("add", full ? "Full" : "Add stop", action("add"), K.accent, K.onAccent, M, 40, !full);
    const refresh = IconButton(M.size(40), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.ink, contentDescription: "Refresh" }));
    const plate = (line, lit, w, h, size) => Box(M.widthIn({ min: w }).heightIn({ min: h }).background(lit ? K.accent : K.box, RoundedCornerShape(8)).padding({ horizontal: 6 }), { contentAlignment: Alignment.Center },
      say(line, size, Bold, lit ? K.onAccent : K.ink));
    const clock = (at, size, weight, color) => Chronometer({ base: at, countDown: true, color, fontSize: size, fontWeight: weight });
    const inTime = (at, size, weight, color) => Row({ horizontalArrangement: gap(4), verticalAlignment: Alignment.Bottom }, say("in", size, Normal, K.soft), clock(at, size, weight, color));
    const failed = ctx.loadError || ctx.state.failed;
    const nothing = !stops.length ? "No stops" : failed && !next ? "No times now" : "Nothing due";
    const why = !stops.length ? (narrow ? "Add a stop" : "Add a stop number") : lists.every(l => l.buses === null) ? (narrow ? "Alerts off" : "No alert running") : "";
    // The head: the soonest bus, its line plate beside its countdown.
    const headW = side ? 150 : W - 2 * E - (flat ? 52 : 0), wideHead = headW >= 170, heroSize = high && wideHead ? 34 : 28;
    const stacked = headW < 140;   // too narrow for the plate beside the countdown
    const big = next
      ? stacked
        ? Column({ verticalArrangement: gap(4) }, plate(next.line, true, 40, 28, 15), clock(next.at, 28, Bold, K.ink), high ? say(place(next.destination), 13, Normal, K.soft, M, { maxLines: 2 }) : null)
        : Row({ horizontalArrangement: gap(12), verticalAlignment: middle }, plate(next.line, true, wideHead ? 64 : 48, 48, wideHead ? 20 : 17),
          Column(M.weight(1), inTime(next.at, heroSize, Bold, K.ink), say(place(next.destination), 13, Normal, K.soft)))
      : Column(say(nothing, narrow ? 20 : 28, Bold, K.ink, M, { maxLines: 2 }), say(why || " ", 13, Normal, K.soft));
    const heroH = next ? (stacked ? (high ? 103 : 69) : 52) : (narrow ? 64 : 52);
    // Rows: a stop with its remove button, then its next buses, all one pitch.
    const rows = [];
    for (const l of lists) {
      rows.push({ key: "s" + l.id, stop: l.id });
      if (l.buses === null) rows.push({ key: "n" + l.id, note: narrow ? "No times" : "No live times" });
      else if (!l.buses.length) rows.push({ key: "n" + l.id, note: "Nothing due" });
      else l.buses.slice(0, per).forEach((b, i) => rows.push({ key: l.id + ":" + i, bus: b, lit: next && b.at === next.at && l.id === next.stop }));
    }
    const rs = small ? 13 : 15;
    const at = new Intl.DateTimeFormat(ctx.locale, { hour: "numeric", minute: "2-digit", timeZone: ctx.timeZone });
    const far = m => (m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m / 10) * 10 + " m");
    const meta = b => (b.metres != null && b.metres > 0 ? far(b.metres) + " away · " : "") + "due " + at.format(new Date(b.at));
    const row = k => r => r.stop
      ? Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: middle },
        say((narrow ? "" : "Stop ") + r.stop, 13, SemiBold, K.soft, M.weight(1)),
        IconButton(M.size(32), { onClick: action("remove", { id: r.stop }) }, Icon("x", M.size(20), { tint: K.soft, contentDescription: "Remove stop " + r.stop })))
      : r.note
        ? Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: middle }, say(r.note, 13, Normal, K.muted))
        : Row(M.fillMaxWidth().fillParentMaxHeight(1 / k), { verticalAlignment: middle, horizontalArrangement: gap(8) },
          plate(r.bus.line, r.lit, small ? 36 : 44, 28, rs),
          narrow ? Spacer(M.weight(1)) : large ? Column(M.weight(1), { verticalArrangement: gap(4) }, say(place(r.bus.destination), 15, SemiBold, K.ink), say(meta(r.bus), 13, Normal, K.soft))
            : say(place(r.bus.destination), side ? 13 : rs, Normal, K.soft, M.weight(1), { maxLines: side ? 2 : 1 }),
          inTime(r.bus.at, side ? 13 : rs, SemiBold, r.lit ? K.accent : K.ink));
    // Few rows in a high cell spread over it rather than leave its foot empty.
    const list = (m, room) => { const pitch = large ? 52 : 40; return LazyColumn(m, items(rows, { key: r => r.key }, row(Math.min(fits(room, pitch, ctx), Math.max(rows.length, fits(room, 88, ctx)))))); };
    const top = Row(M.fillMaxWidth().height(40), { verticalAlignment: middle, horizontalArrangement: gap(4) },
      say(stacked && next ? "Bus in" : W < 170 ? "Bus" : "Next bus", 15, Normal, K.soft, M.weight(1)), narrow || side ? null : refresh, add);
    if (flat) return root(Row(M.fillMaxSize().padding({ horizontal: E, vertical: 12 }), { horizontalArrangement: gap(12), verticalAlignment: middle },
      Column(M.weight(1), big), add));
    const empty = well(K, M.weight(1).fillMaxWidth(), { verticalArrangement: Arrangement.Center, horizontalAlignment: Alignment.CenterHorizontally },
      plate("27", true, 64, 48, 20));
    if (side) return root(Row(M.fillMaxSize().padding(E), { horizontalArrangement: gap(16) },
      Column(M.width(headW).fillMaxHeight(), top, Spacer(M.height(8)), big),
      stops.length ? list(M.weight(1).fillMaxHeight(), H - 2 * E) : Column(M.weight(1).fillMaxHeight(), empty)));
    const room = H - 2 * E - 40 - 8 - heroH - 12;
    return root(Column(M.fillMaxSize().padding(E), top, Spacer(M.height(8)), big, Spacer(M.height(12)),
      !stops.length ? (room >= 80 ? empty : Spacer(M.weight(1))) : room >= 40 ? list(M.weight(1).fillMaxWidth(), room) : Spacer(M.weight(1))));
  },
};
