"use strict";
// Blooming Treasure master dashboard. Every order (website, phone, walk-in, wire) in one place, on top of Hana.
// Data comes only through the dash_* database functions; each call carries this person's key and device.
const CH = { web: "Web", phone: "Phone", walkin: "Walk-in", wire: "Wire" };
const ST = { received: "To make", preparing: "Being made", ready: "Ready", out: "On its way", delivered: "Done", cancelled: "Cancelled" };
const EV = { "order.received": "Order received", "prep.started": "Started making", "order.ready": "Ready", "pickup.ready": "Ready for pickup",
  "bloom.photo_added": "Arrangement photo added", "delivery.assigned": "Driver assigned", "delivery.unassigned": "Driver removed",
  "delivery.booked": "Courier booking", "delivery.out": "Out for delivery", "delivery.completed": "Delivered", "pickup.collected": "Collected",
  "delivery.failed": "Could not deliver", "delivery.delayed": "Running late", "issue.resolved": "Problem cleared", "order.cancelled": "Cancelled",
  "note.added": "Note", "media.added": "File added", "step.undone": "Undone", "order.restored": "Put back", "order.edited": "Order details changed", "order.redelivery": "To be delivered again" };
const STEPS = ["prep.started", "order.ready", "pickup.ready", "delivery.out", "delivery.completed", "pickup.collected", "delivery.failed", "delivery.delayed"];   // what Undo can take back
const SRC = { shopify: "website", hana: "Hana", hana_mark: "marked in Hana, not verified", shopify_mark: "marked in Shopify, not verified", burq: "Burq", driver: "driver", staff: "staff" };
const MSG = { confirm_phone: "We have your order", bloom_reveal: "Arrangement photo", on_its_way: "On its way", delivered: "Delivered", delivery_problem: "Delivery problem",
  pickup_ready: "Ready to collect", review_ask: "Review invitation", review_nudge: "Review reminder", thank_you_15: "Thank-you 15% code" };
const MSG_STATE = { shadow: "Recorded only", queued: "Waiting to send", sent: "Sent", skipped: "Skipped", failed: "Failed", held: "On hold" };
const ACT = { "order.redeliver": "Asked for a second delivery", "order.edit": "Changed an order's delivery details", "order.cancel": "Cancelled the order", "order.uncancel": "Put a cancelled order back", "order.new": "Typed in a new order", "order.new.paid": "Marked a typed-in order paid", "order.new.cancel": "Cancelled a typed-in order", "order.new.text": "Texted a pay link",
  "order.new.email": "Emailed a pay link", "team.code": "Made an access code", "device.code": "Signed in with an access code", "device.first": "Signed in on a first device", "device.asked": "New device asked for access", "order.view": "Opened an order", "customer.view": "Opened a customer",
  "orders.search": "Searched orders", "orders.export": "Exported orders", "customers.search": "Searched customers", "order.start": "Started making", "order.ready": "Marked ready", "order.out": "Marked out for delivery",
  "order.delivered": "Marked delivered", "order.problem": "Marked could not deliver", "order.delayed": "Marked running late", "order.resolve": "Cleared a problem", "order.undo": "Undid a step", "chat.view": "Read a customer's texts", "chat.send": "Sent a text", "order.burq_book": "Picked a Burq courier",
  "order.assign": "Assigned a driver", "order.unassign": "Removed the driver", "order.note": "Added a note", "order.sms_yes": "Recorded yes to texts", "order.sms_no": "Recorded no to texts",
  "order.burq_quote": "Asked Burq for a price", "order.burq_book": "Confirmed a Burq booking", "order.burq_cancel": "Cancelled a Burq request", "media.add": "Added a file",
  "driver.claim": "Took a delivery", "driver.start": "Started a delivery", "driver.delivered": "Delivered", "driver.problem": "Reported a problem", "driver.note": "Added a note",
  "team.add": "Added a person", "team.active": "Switched a person on or off", "team.relink": "Made a new link", "team.rename": "Renamed a person", "team.role": "Changed a role",
  "team.device": "Approved, blocked or removed a device", "burq.quoted": "Burq price received", "burq.booked": "Burq booking made", "burq.failed": "Burq request failed",
  "pc.add": "Added a person (shop PC)", "pc.bless": "Approved the shop PC's browser", "pc.disable": "Switched a person off (shop PC)", "pc.enable": "Switched a person on (shop PC)", "pc.device": "Changed a device (shop PC)" };
const SHOP = [-76.736782, 39.315908], TRACK = "https://bloomingtreasure.com/pages/track#";
const app = document.getElementById("app"), pick = document.getElementById("pick");
let home = null, route = { view: "today" }, mounted = "", viewBox, drawerBox, busy = false, detail = null, cust = null, team = null;
const isOwner = () => home && home.me.role === "owner";
const open_ = o => !["delivered", "cancelled"].includes(o.status);
const B = (label, fn, cls = "", more = {}) => el("button", { class: "btn " + cls, type: "button", disabled: busy, onclick: e => { e.stopPropagation(); fn(e); }, ...more }, label);
const chipRow = (opts, get, set) => el("div", { class: "chips" }, opts.map(([v, label]) => el("button", { class: "chip", type: "button", "aria-pressed": String(get() === v), onclick: () => { set(v); show(); } }, label)));
const select = (opts, value, on, label) => el("select", { class: "in", "aria-label": label, onchange: e => on(e.target.value) }, opts.map(([v, t]) => el("option", { value: v, selected: v === value }, t)));
const dayLabel = iso => !iso ? "No date" : iso === home.today ? "Today" : iso === addDays(home.today, 1) ? "Tomorrow" : iso === addDays(home.today, -1) ? "Yesterday" : fmtDate(iso);
// Where an order came from (Ads Analytics, owner 2026-12-03): one short word per order, drawn as a small mark right
// after the order type. [mark, full name, group]; no mark = the order type already says it. Groups: paid ads, found us
// online for free, the shop's own (phone, counter, word of mouth), wire services.
const CAME = { gads: ["Ad", "Google Ads", "paid"], meta_ads: ["IG Ad", "Instagram / Facebook ad", "paid"], ai_ads: ["AI Ad", "ChatGPT ad", "paid"],
  google: ["G", "Google search (not an ad)", "free"], gbp: ["Map", "Google Maps / Business listing", "free"], ai: ["AI", "ChatGPT / AI answer", "free"], bing: ["b", "Bing / other search", "free"],
  social: ["IG", "Instagram / Facebook", "free"], email: ["@", "One of our emails", "free"], direct: ["↗", "Came straight to the website", "free"], other: ["•", "Another website", "free"],
  referral: ["♥", "Friend or family", "own"], repeat: ["↻", "Repeat customer", "own"], driveby: ["By", "Drove by / saw the shop", "own"],
  phone: ["", "Phone call, no ad matched", "own"], walkin: ["", "Walk-in", "own"], app: ["", "Typed in by the shop", "own"],
  wire_bloomnet: ["BN", "Bloomnet", "wire"], wire_ftd: ["FTD", "FTD", "wire"], wire_teleflora: ["TF", "Teleflora", "wire"], wire: ["", "Wire service", "wire"] };
const PAID = ["gads", "meta_ads", "ai_ads"];
// The words arrive apart from the 15-second feed, a screenful at a time; an order with none yet is asked again after 5 minutes.
const srcOf = {}, srcAsked = {}; let srcWait = [], srcT = 0, srcOff = false;
const srcBadge = w => { const s = CAME[w]; return s && s[0] ? el("span", { class: "src " + s[2], title: "Came from: " + s[1], "aria-label": "Came from " + s[1] }, s[0]) : null; };
function srcMark(o) {
  if (!o || !o.id || srcOff) return null;
  if (srcOf[o.id] === undefined || (srcOf[o.id] === null && Date.now() - srcAsked[o.id] > 3e5)) { srcOf[o.id] = null; srcAsked[o.id] = Date.now(); srcWait.push(o.id); clearTimeout(srcT); srcT = setTimeout(srcFetch, 80); }
  return srcOf[o.id] ? srcBadge(srcOf[o.id]) : null;
}
async function srcFetch() {
  const ids = [...new Set(srcWait)].slice(0, 600); srcWait = srcWait.filter(id => !ids.includes(id)); if (!ids.length) return;
  let r; try { r = await call("dash_sources", { p_ids: ids }); } catch (e) { srcOff = true; return; }      // no badges rather than an error on every screen
  let got = 0; for (const id of ids) if (r && r[id]) { srcOf[id] = r[id]; got++; }
  if (srcWait.length) srcT = setTimeout(srcFetch, 80);
  if (got && home && !typing()) show();
}
// Deluxe / Premium (owner, 2026-12-16: a Standard was made for a Deluxe order because the size got missed). The size is
// read from the item's own words ("Blush Elegance - Deluxe / Wrapped", "Size: Deluxe."). "Premium" is also used for other
// things (handwritten card, wrapping paper, blooms), so it only counts where it stands as a size.
const SIZE_SAID = /\bsize\s*:?\s*(standard|deluxe|premium)\b/i, SIZE_DLX = /\bdeluxe\w?\b/i,
  SIZE_PRM = /(?:^\s*|[-\u2013\u2014\/(:]\s*|\bchoice\s+|\bin\s+)premium\b(?!\s+(?:hand|bloom|flower|dish|wrap|paper|vase|qualit|rose|stem|card|proposal|ribbon|choco|green|red|pink|white))|\bpremium\s+(?:size|version|upgrade)\b|\S\s+premium\s*$/i;
function sizeOf(name) {
  const s = String(name || ""), said = SIZE_SAID.exec(s);
  if (said) return /standard/i.test(said[1]) ? "" : /deluxe/i.test(said[1]) ? "Deluxe" : "Premium";
  return SIZE_DLX.test(s) ? "Deluxe" : SIZE_PRM.test(s) ? "Premium" : "";
}
function saidOf(o) {      // the words an order is described with. The Orders lists carry no items: the open orders' feed has them
  const fed = !o.items && !(o.detail && o.detail.items) && home && home.orders.find(x => x.id === o.id);
  const items = o.items || (o.detail && o.detail.items) || (fed && fed.items) || [];
  return items.length ? items.map(i => i.name) : [o.arrangement];
}
function sizesOf(o) {
  const got = new Set(saidOf(o).map(sizeOf));
  return ["Premium", "Deluxe"].filter(x => got.has(x));
}
const sizeTag = s => el("span", { class: "tag sz " + s.toLowerCase(), title: "The customer paid for the " + s + " size" }, s);
// An item's name with its size picked out of the text
function itemName(name) {
  const t = plain(name), s = sizeOf(t), at = s ? (m => m ? m.index : -1)(new RegExp("\\b" + s, "i").exec(t)) : -1;
  const hits = at < 0 ? [] : [[at, s.length, "sz " + s.toLowerCase()]];
  const calm = presCalm(t);      // same length as t, with "no vase" blanked
  const picked = PRES_PICKED.exec(calm), from = picked ? picked.index : 0;
  for (const [re, cls] of [[PRES_WRAP_G, "pr wrap"], [PRES_VASE_G, "pr vase"]]) { re.lastIndex = from; for (let m; (m = re.exec(calm));) hits.push([m.index, m[0].length, cls]); }
  if (!hits.length) return t;
  hits.sort((a, b) => a[0] - b[0]);
  const out = []; let done = 0;
  for (const [i, n, cls] of hits) { if (i < done) continue; out.push(t.slice(done, i), el("mark", { class: cls }, t.slice(i, i + n))); done = i + n; }
  return out.concat(t.slice(done));
}
// Wrapped or in a vase (owner, 2026-12-22: "just how we did for ... standard or deluxe or premium i want that to be done
// for if its wrapped or glass vase"). Read from the same words as the size: the website's own choice ("Blush Elegance -
// Deluxe / Wrapped", "... / Glass Vase"), an add-on line ("Christian Dior wrapping paper", "Illume Glow Glass Vase"), or
// what was typed in Hana / sent by a wire service ("2dz Red Roses - Wrapped", "... in a clear glass vase"). Nothing said
// = no tag: it never guesses.
const PRES_NO = /\b(?:no|not|without|w\/o)\s+(?:a\s+|the\s+)?(?:glass\s+|clear\s+)?(?:vase|wrap\w*)/ig;
const PRES_WRAP = /\bwrap(?:ped|ping|s)?(?:\s+paper)?\b|\b(?:white|pink|black|red|gold|kraft|brown)\s+paper\b|^\s*(?:white|pink|black)\s*&\s*gold\s*$|^\s*christian dior\s*$/i,
  PRES_VASE = /\b(?:(?:clear|glass)\s+(?:[\w-]+\s+){0,2})?vase\b|\b(?:glass|clear)\s+(?:cube|cylinder|bowl|jar)\b/i, PRES_GLASS = /\b(?:glass|clear)\b/i,
  PRES_PICKED = /\s\/\s*(wrapped|glass vase)\s*$/i;      // the website's own choice at the end of the name: it alone decides
const PRES_WRAP_G = new RegExp(PRES_WRAP.source, "ig"), PRES_VASE_G = new RegExp(PRES_VASE.source, "ig");
const presCalm = t => String(t).replace(PRES_NO, m => " ".repeat(m.length));
function presOf(name) {      // -> "" | "wrap" | "vase" | "glass" | "wrap+vase" ...
  const all = presCalm(plain(name)), picked = PRES_PICKED.exec(all), s = picked ? picked[1] : all, vases = s.match(PRES_VASE_G) || [];
  return [PRES_WRAP.test(s) && "wrap", vases.length && (vases.some(v => PRES_GLASS.test(v)) ? "glass" : "vase")].filter(Boolean).join("+");
}
// The paper or the vase by name, when the order says which ("Christian Dior wrapping paper", "Illume Glow Glass Vase")
const paperOf = n => { const t = plain(n).trim(), m = /^(.{2,40}?)\s+wrapping paper$/i.exec(t); return m ? m[1] : /^(?:(?:white|pink|black)\s*&\s*gold|christian dior)$/i.test(t) ? t : ""; };
const vaseOf = n => { const t = plain(n).trim(); return /^[^,\/]{3,40}\bvase$/i.test(t) && !/\s-\s|\bin\b/i.test(t) ? t : ""; };
function presOfOrder(o) {
  const said = saidOf(o), got = new Set(said.flatMap(n => presOf(n).split("+"))), x = o.detail && o.detail.extras || {};
  const wrapX = plain(x.Wrapping || "").trim(), vaseX = /^as shown$/i.test(String(x.Vase || "").trim()) ? "" : plain(x.Vase || "").trim();      // the website's own lines
  if (wrapX) got.add("wrap"); if (vaseX) got.add(PRES_GLASS.test(vaseX) ? "glass" : "vase");
  return { wrap: got.has("wrap"), vase: got.has("glass") ? "Glass vase" : got.has("vase") ? "Vase" : "",
    paper: wrapX || said.map(paperOf).find(Boolean) || "", vaseName: vaseX || said.map(vaseOf).find(Boolean) || "" };
}
const presTags = o => { const p = presOfOrder(o); return [p.wrap && el("span", { class: "tag pr wrap", title: "The customer chose it wrapped" + (p.paper ? ": " + p.paper : "") }, "Wrapped"),
  p.vase && el("span", { class: "tag pr vase", title: "It goes in a vase" + (p.vaseName ? ": " + p.vaseName : "") }, p.vase)]; };
// 063: an order that is delivered a second time is an order of its own (source "redelivery", no price), marked `again`.
const isAgain = o => !!(o && (o.again || o.source === "redelivery"));
const isInv = o => !!(o && o.source === "invoice");                  // (066) the order a paid invoice made: it lives only in Bloom Desk
const noSrc = o => isAgain(o) || isInv(o);                           // nothing in Shopify or Hana stands behind it
const nthTime = o => { const n = o.again && Number(o.again.n) || 1; return n === 1 ? "Second" : n === 2 ? "Third" : (n + 1) + "th"; };
const cardTodo = o => o.card && !o.card_written && !noSrc(o);      // nothing reports back whether a second card was written
const chTag = o => [isAgain(o) && el("span", { class: "tag rd", title: nthTime(o) + " delivery of this order. No charge." }, "Redelivery"), isInv(o) && el("span", { class: "tag inv", title: "Made by a paid invoice" }, "Invoice"), sizesOf(o).map(sizeTag), presTags(o), el("span", { class: "tag " + o.channel }, CH[o.channel] || o.channel), srcMark(o)];
const stPill = o => el("span", { class: "st " + o.status }, o.fulfil === "pickup" && o.status === "delivered" ? "Collected" : o.fulfil === "pickup" && o.status === "ready" ? "Ready for pickup" : ST[o.status]);
const who = o => o.recipient && o.recipient.name || o.for || "";
// How an order is named in notices: the person (or the arrangement) plus the short order number, not an 11-digit Hana number.
const label = o => (who(o) || o.arrangement || "Order") + " (" + shortNo(o) + ")";
const LATE_HOUR = 14;      // late alarm: a delivery for today still in the shop at 2pm (shop time)
const shopHour = () => Number(new Date(home.now).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false })) % 24;
const notOut = o => o.fulfil === "delivery" && o.due_date === home.today && ["received", "preparing", "ready"].includes(o.status) && shopHour() >= LATE_HOUR;
// Card Studio (pen plotter) and Ribbon Studio (banner printer) are apps on the shop PC. From the shop PC's own copy of
// this page the local server starts them, hands over the order and brings their window forward (loop/board_server.py);
// anywhere else the best we can do is the app's local address, which only answers on the shop PC while the app is open.
const STUDIOS = { card: ["Card Studio", "http://localhost:5070/"], ribbon: ["Ribbon Studio", "http://localhost:5075/"] };
const ON_SHOP_PC = ["localhost", "127.0.0.1"].includes(location.hostname);
// Since 2026-11-29 a studio opens INSIDE the Orders app (one window, no start-up wait): a panel over the screen with the
// studio's own page in a frame that is kept alive once loaded. `own` = the old way, the studio's separate window.
const studio = { box: null, frames: {}, app: "" };
function hideStudio() { if (studio.box) studio.box.hidden = true; studio.app = ""; document.body.classList.remove("studio-on"); for (const b of document.querySelectorAll(".nav[data-s]")) b.removeAttribute("aria-current"); }
// `card` = {m: message, to, day, ch: changed here}: Card Studio reads Shopify / Hana by itself, so a message added or
// changed in Bloom Desk travels with the order.
// `fresh` (Card Studio only) = open its "Write a card" box: a card with no order behind it.
async function openStudio(app, find, own, card, fresh) {
  const more = find && card ? "&card=" + encodeURIComponent(JSON.stringify(card)) : "";
  const [name, url] = STUDIOS[app], link = url + (find ? "#find=" + encodeURIComponent(find) + more : "");
  if (!ON_SHOP_PC) { toast(name + " runs on the shop PC. Open the Orders tool there."); return; }
  if (!own) {
    let j;
    try { j = await (await fetch("/api/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app, embed: true }) })).json(); }
    catch (e) { return openStudio(app, find, true, card, fresh); }       // an older local server: fall back to the separate window
    if (!j.ok) return toast(j.why || name + " could not be opened.", true);
    if (!studio.box) document.body.append(studio.box = el("div", { id: "studio", hidden: true },
      el("div", { class: "stbar" }, el("button", { class: "btn s", type: "button", onclick: hideStudio }, icon("back", 15), " Back to orders"), studio.title = el("b", {}),
        studio.fresh = el("button", { class: "btn s p", type: "button", id: "st-newcard", onclick: () => openStudio("card", "", false, null, true) }, "+ Write a card (no order needed)"),
        el("div", { class: "grow" }), el("button", { class: "btn s q", type: "button", onclick: () => openStudio(studio.app, "", true) }, "Open in its own window")),
      studio.hold = el("div", { class: "sframes" })));
    // a new address with the order in it: the studio's page reads "#find=" when it loads and whenever it changes
    const src = url + (fresh ? "#new=" + Date.now() : find ? "#find=" + encodeURIComponent(find) + more + "&t=" + Date.now() : "");
    let f = studio.frames[app];
    if (!f) studio.hold.append(f = studio.frames[app] = el("iframe", { src, title: name, allow: "clipboard-write" }));
    else if (find || fresh) f.src = src;
    studio.fresh.hidden = app !== "card";
    for (const [k, x] of Object.entries(studio.frames)) x.hidden = k !== app;
    studio.app = app; studio.title.textContent = name; studio.box.hidden = false; document.body.classList.add("studio-on");
    for (const b of document.querySelectorAll(".nav[data-s]")) { if (b.dataset.s === app) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
    return;
  }
  toast("Opening " + name + "…");
  try {
    const r = await fetch("/api/open", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app, find: find || "" }) }), j = await r.json();
    if (!j.ok) return toast(j.why || name + " could not be opened.", true);
    toast(fresh ? name + " is open. Press “+ Write a card” at the top of its list." : !find ? name + " is open." : j.handed ? `${name} is open on order ${find}.` : `${name} is open. Close and reopen it once, then it will jump to the order by itself.`);
  } catch (e) { window.open(link, "_blank", "noopener"); }      // an old local server without the launcher: plain link
}
const bannerNote = o => !o.banner ? "" : noSrc(o) ? "banner" : o.banner.printed ? "banner printed ✓" : "banner not printed";
const cardNote = o => !o.card ? "" : noSrc(o) ? "card message" : o.card_written ? "card written ✓" : "card not written";

// ------------------------------------------------------------------------------------------ data + actions
async function call(fn, body) {
  try { return await rpc(fn, body); }
  catch (e) { if (e.code === "LP403" || e.code === "42501") { home = null; gate(e.code === "LP403" ? "pending" : "gone"); } throw e; }
}
let seen = null;
async function refresh(pre) {      // pre = answers already fetched (at start-up)
  const [h, c] = pre || await Promise.all([call("dash_home"), call("dash_chats").catch(() => null)]);
  home = h;
  if (c) { if (chats && c.unread > chats.unread && route.view !== "chat") toast("New text from a customer", false, ["Open", () => go("chat")]); chats = c; }
  const fresh = seen ? home.orders.filter(o => !seen.has(o.id) && open_(o)) : [];      // orders that arrived since the last look
  if (fresh.length) { toast(fresh.length === 1 ? `New ${CH[fresh[0].channel].toLowerCase()} order: ${fresh[0].arrangement || ordNo(fresh[0].order)}` : `${fresh.length} new orders`);
    if (document.visibilityState !== "visible") document.title = `(${fresh.length}) New order · Blooming Treasure`; }
  seen = new Set(home.orders.map(o => o.id));
  if (isDate(T.day) && route.view === "today") loadDay();      // a picked day's finished orders are not in the feed
  if (isDate(D.day) && route.view === "deliveries") loadDlvDay();
}
async function act(o, action, arg = {}, quiet) {
  if (busy) return; busy = true; show();
  try {
    const undo = action === "undo", r = undo ? await call("dash_undo", { p_order: o.id }) : action === "burq_book" ? await call("dash_burq_book", { p_order: o.id, p_job: arg.job, p_quote: arg.quote })
      : await call("dash_action", { p_order: o.id, p_action: action, p_arg: { nonce: nonce(), ...arg } });
    await Promise.all([refresh(), route.order && loadDetail()]);
    if (detail) detail.line = feedLine(detail.id);      // both are fresh now
    if (undo) toast(r.told ? `Undone: ${label(o)}. The buyer was already sent a message about that step.` : "Undone: " + label(o), !!r.told);
    else quiet || toast("Saved: " + label(o), false, ["start", "ready", "out", "delivered", "problem", "delayed"].includes(action) && ["Undo", () => act(o, "undo")]);
  }
  catch (e) { toast("Not saved: " + e.message, true); }
  finally { busy = false; show(); }
}
// Burq's courier fell through (the courier cancelled, Burq cancelled it, or it failed) on an order that is still
// open: the order is the shop's again, so its own buttons, the driver picker and "Burq it" come back (2026-11-30).
const BURQ_DEAD = ["provider_canceled", "burq_canceled", "customer_canceled", "failed", "returned"];
const burqDead = o => !!(o && o.delivery && o.delivery.provider === "burq" && BURQ_DEAD.includes(o.delivery.status) && open_(o));
const burqLive = o => !!(o && o.delivery && o.delivery.provider === "burq" && !burqDead(o));
function nextStep(o) {
  const pickup = o.fulfil === "pickup", burq = burqLive(o);
  if (o.problem || o.issue) return ["Sorted, clear it", "resolve"];
  if (o.status === "received") return ["Start making", "start"];
  if (o.status === "preparing") return [pickup ? "Ready for pickup" : "Ready", "ready"];
  if (o.status === "ready") return pickup ? ["Collected", "delivered"] : burq ? null : ["Out for delivery", "out"];
  if (o.status === "out") return burq ? null : ["Delivered", "delivered"];
  return null;
}

// ------------------------------------------------------------------------------------------ shell + routes
function go(view, extra = "") { hideStudio(); location.hash = "#/" + view + extra; }
// Opening a popup adds a step to the browser history; closing it steps back, so the Back button never re-opens a closed popup.
const openOrder = id => { drawer.pushed = true; go(route.view, "/o/" + id); }, openCustomer = id => { drawer.pushed = true; go(route.view, "/c/" + id); };
function closeDrawer() { if (drawer.pushed && (route.order || route.customer)) history.back(); else go(route.view); }
function parseRoute() {
  const p = location.hash.replace(/^#\/?/, "").split("/");
  route = { view: views[p[0]] && (isOwner() || !views[p[0]].owner) ? p[0] : "today", order: p[1] === "o" ? p[2] : null, customer: p[1] === "c" ? p[2] : null };
}
const PHONE = matchMedia("(max-width:860px)"), NARROW = matchMedia("(max-width:1199px)");      // phone layout; too narrow for the five-column board
const findHint = () => PHONE.matches ? "Search" :"Search orders: name, phone, number, address, card";
for (const m of [PHONE, NARROW]) m.addEventListener("change", () => { if (!home) return; const f = document.getElementById("find"); if (f) f.placeholder = findHint(); show(); });      // phone turned, window resized
addEventListener("click", e => {       // a tap anywhere else closes the phone's "More" sheet
  const s = document.querySelector(".side.open"); if (s && !e.target.closest(".morebtn")) s.classList.remove("open"); });
function shell() {
  // Big screens: one sidebar, in the order of `views`. Phones: a bottom bar with the PRIMARY sections + "More", which
  // opens a sheet holding the rest. Same buttons for both: `order` keeps the sidebar order although the DOM is grouped.
  // The sidebar is in named groups (2026-12-04): each section's `order` puts it under its heading. It scrolls by
  // itself on a short screen and folds to icons with the button at its foot (kept per browser).
  const PRIMARY = ["today", "chat", "orders", "deliveries"];
  const GROUPS = [["Workspace", ["today", "prep", "orders", "allorders", "neworder", "deliveries", "register", "invoices"]], ["Communication", ["chat", "messages", "customers"]], ["Business", ["reports", "ads"]], ["Creative tools", ["@card", "@cardnew", "@ribbon"]], ["Management", ["team", "activity"]]];
  const place = id => { const g = GROUPS.findIndex(x => x[1].includes(id)); return g < 0 ? 900 : (g + 1) * 100 + 1 + GROUPS[g][1].indexOf(id); };
  const navs = Object.entries(views).filter(([, v]) => (isOwner() || !v.owner) && (!v.shopPc || ON_SHOP_PC)).map(([id, v]) => [id, el("button", { class: "nav", type: "button", "data-v": id, title: v.title, style: "order:" + place(id), onclick: () => go(id) }, icon(v.icon || id, 20), el("span", {}, v.title))]);
  const heads = GROUPS.filter(([, ids]) => ids.some(id => id[0] === "@" ? ON_SHOP_PC : navs.some(n => n[0] === id))).map(([name]) => el("div", { class: "navh", style: "order:" + (GROUPS.findIndex(g => g[0] === name) + 1) * 100, "aria-hidden": "true" }, el("span", {}, name)));
  let slim = false; try { slim = localStorage.getItem("loop_side") === "slim"; } catch (e) { /* private window */ }
  app.classList.toggle("slim", slim);
  const fold = el("button", { class: "nav fold", type: "button", style: "order:960", "aria-pressed": String(slim), title: slim ? "Show the section names" : "Fold the sidebar to icons", "aria-label": "Fold the sidebar to icons",
    onclick: () => { const on = !app.classList.contains("slim"); app.classList.toggle("slim", on); fold.setAttribute("aria-pressed", String(on)); fold.title = on ? "Show the section names" : "Fold the sidebar to icons";
      try { localStorage.setItem("loop_side", on ? "slim" : "wide"); } catch (e) { /* private window */ } if (home) show(); } }, icon("back", 18), el("span", {}, "Fold sidebar"));
  const pick = main => navs.filter(([id]) => PRIMARY.includes(id) === main).map(x => x[1]);
  const find = el("input", { type: "search", placeholder: findHint(), "aria-label": "Search every order by name, phone, order number, address or card message", id: "find",
    oninput: e => { const q = e.target.value.trim(); clearTimeout(find.t); if (q.length >= 3) find.t = setTimeout(() => searchAll(q), 300);
      else if (!q && O.q && route.view === "allorders") { O.q = ""; O.range = "30"; mounted = ""; show(); } },      // box emptied: back to the normal list      // results appear while typing, from the 3rd letter
    onkeydown: e => { if (e.key === "Enter" && e.target.value.trim()) { clearTimeout(find.t); searchAll(e.target.value.trim()); } } });
  const searchAll = q => { O.q = q; O.range = "all"; mounted = ""; if (route.view === "allorders" && !route.order && !route.customer) show(); else go("allorders"); };
  viewBox = el("div", { class: "view" }); drawerBox = el("div");
  app.replaceChildren(
    el("nav", { class: "side", "aria-label": "Sections" }, el("div", { class: "brand", style: "order:-1" }, el("span", { class: "bfull" }, "Blooming Treasure"), el("span", { class: "bshort", "aria-hidden": "true" }, "BT"), el("small", {}, "Bloom Desk")), pick(true), heads,
      el("div", { class: "more" }, pick(false),
        ON_SHOP_PC && el("button", { class: "nav", type: "button", "data-s": "card", style: "order:" + place("@card"), title: "Opens the card writer (pen plotter) on the shop PC.", onclick: () => openStudio("card") }, icon("card", 20), el("span", {}, "Card Studio")),
        ON_SHOP_PC && el("button", { class: "nav", type: "button", id: "nav-cardnew", style: "order:" + place("@cardnew"), title: "Write a card for anybody, any time. No order needed.", onclick: () => openStudio("card", "", false, null, true) }, icon("card", 20), el("span", {}, "Write a card")),
        ON_SHOP_PC && el("button", { class: "nav", type: "button", "data-s": "ribbon", style: "order:" + place("@ribbon"), title: "Opens the banner ribbon printer app on the shop PC.", onclick: () => openStudio("ribbon") }, icon("ribbon", 20), el("span", {}, "Ribbon Studio")),
        el("div", { class: "me", style: "order:951" }, home.me.name + " · " + (home.me.role === "florist" ? "staff" : home.me.role), el("br"), el("button", { type: "button", onclick: async () => await ask("Sign out on this device?", "Sign out") && signOut() }, "Sign out"))),
      el("button", { class: "nav morebtn", type: "button", style: "order:940", "aria-label": "More sections", onclick: e => e.currentTarget.parentElement.classList.toggle("open") }, icon("more", 20), el("span", {}, "More")),
      el("div", { class: "sp", style: "order:950" }), fold),
    el("main", {}, el("div", { class: "top" }, el("div", { class: "find" }, icon("search", 16), find), el("div", { class: "grow" }), el("span", { id: "mode" }),
      el("button", { class: "btn s p", id: "newbtn", type: "button", title: "Type in a pickup or carry-out order", "aria-label": "New order", onclick: () => go("neworder") }, "+", el("span", { class: "hide-m" }, " New order")),
      el("button", { class: "rbtn", id: "refresh", type: "button", title: "Get the newest version of this app", "aria-label": "Refresh the app", onclick: refreshApp }, icon("refresh", 17)),
      el("button", { class: "pill", id: "health", type: "button", onclick: () => health().wireOut ? hanaSignBox() : systemBox() })), viewBox),
    drawerBox);
  appWatch();
}
function health() {
  const age = k => home.beats[k] ? (new Date(home.now) - new Date(home.beats[k].at)) / 60000 : 1e9, hour = shopHour();
  const late = age("orders") > 6, hana = hour >= 7 && hour < 21 && (age("hana") > 12 || (home.beats.hana && home.beats.hana.info.ok === false));
  // the shop PC's own Hana sign-in (wire messages + delivered marks): lost when Hana ends the session (2026-12-03: nobody noticed for two days)
  const wireOut = !late && !!home.beats.wire && home.beats.wire.ok === false && age("wire") < 30;
  return { late, hana, wireOut, age, cls: late ? "bad" : hana || wireOut ? "warn" : "", text: late ? "Shop PC is not sending orders" : hana ? "Hana feed is behind" : wireOut ? "Signed out of Hana" : "Up to date" };
}
function paintHealth() { const h = health(), hp = document.getElementById("health"); if (hp) { hp.className = "pill " + h.cls; hp.textContent = h.text; } }
function show() {
  if (!home) return;
  parseRoute();
  const stay = mounted === route.view && !document.documentElement.classList.contains("locked") && [scrollX, scrollY, (app.querySelector(".cols") || {}).scrollLeft || 0];      // same screen: put the scroll back after the redraw
  for (const b of app.querySelectorAll(".nav")) {
    b.toggleAttribute("aria-current", b.dataset.v === route.view); if (b.dataset.v === route.view) b.setAttribute("aria-current", "page");
    const n = b.dataset.v === "team" ? home.pending_devices : b.dataset.v === "chat" ? chats && chats.unread : b.dataset.v === "today" ? home.orders.filter(o => open_(o) && (o.problem || o.issue || notOut(o))).length : 0;
    const old = b.querySelector("b"); if (old) old.remove(); if (n) b.append(el("b", {}, n));
  }
  const mb = app.querySelector(".morebtn");
  if (mb) { const hid = [...app.querySelectorAll(".more .nav b")].reduce((a, x) => a + (Number(x.textContent) || 0), 0), old = mb.querySelector("b");
    if (old) old.remove(); if (hid) mb.append(el("b", {}, hid)); mb.classList.toggle("cur", !!app.querySelector(".more .nav[aria-current]")); }
  paintHealth();
  document.getElementById("mode").replaceChildren(home.mode !== "live" ? el("span", { class: "pill note hide-m", title: "Customers are not being emailed or texted yet." }, "Record-only: customers are not messaged") : "");
  if (mounted !== route.view) { document.body.classList.remove("prodfull"); viewBox.replaceChildren(); mounted = route.view; viewBox.className = "view" + (views[mounted].cls ? " " + views[mounted].cls : ""); viewBox.removeAttribute("style"); views[mounted].mount(viewBox); scrollTo(0, 0); }
  views[mounted].update();
  drawer();
  if (stay) { const c = app.querySelector(".cols"); if (c && stay[2]) c.scrollLeft = stay[2]; if (scrollY !== stay[1]) scrollTo(stay[0], stay[1]); }
}
function gate(state) {
  clearInterval(gate.t);
  const msg = { none: ["Sign in", "Type the access code the owner gave you. It works once; after that this device stays signed in."],
    pending: ["This device is waiting for approval", `Ask the owner to approve “${deviceLabel()}” under Team in the dashboard. This page will open by itself once approved.`],
    blocked: ["This device has been blocked", "Ask the owner if you think this is a mistake."],
    gone: ["This sign-in is no longer active", "Ask the owner for a new access code and type it here."], offline: ["Can't reach the order system", "Trying again by itself every few seconds. If this keeps coming back and a VPN is on, switch the VPN off or try mobile data."] }[state];
  app.replaceChildren(el("div", { class: "gate" }, el("h1", {}, msg[0]), el("p", { class: "sub" }, msg[1]),
    (state === "none" || state === "gone") && codeBox(r => r.role === "driver" ? location.replace(ON_SHOP_PC ? "driver.html" : PUBLIC.driver) : start()),
    (state === "none" || state === "gone") && el("small", { class: "sub" }, "The owner makes a code under Team. A personal link still works too: just open it."),
    state === "pending" || state === "blocked" ? el("button", { class: "btn q", type: "button", onclick: signOut }, "Sign in as someone else") : null,
    state === "offline" && el("button", { class: "btn p", type: "button", id: "try-now", onclick: e => { e.target.disabled = true; e.target.textContent = "Trying…"; start(); } }, "Try now")));
  if (state === "pending") gate.t = setInterval(async () => { if (await hello() === "approved") { clearInterval(gate.t); start(); } }, 8000);
  gate.off = state === "offline"; if (gate.off) gate.t = setTimeout(start, 3000);      // clearInterval clears a timeout too
}
addEventListener("online", () => { if (gate.off) start(); });
document.addEventListener("visibilitychange", () => { if (gate.off && document.visibilityState === "visible") start(); });
async function start() {
  if (start.on) return; start.on = true; clearInterval(gate.t);      // one try at a time
  try { await begin(); } finally { start.on = false; }
}
async function begin() {
  if (!readLink(false)) return gate("none");
  // The orders are asked for at the same moment as the sign-in check: one wait instead of two. On a device that is
  // not approved (or brand new) the early answer is just an error; it is thrown away and nothing is shown.
  const early = Promise.all([rpc("dash_home"), rpc("dash_chats").catch(() => null)]).catch(() => null);
  // The orders only ever come to an approved device, so when they arrive first (or the sign-in check gets lost) they
  // are proof enough. Not while a link is waiting to be judged: hello() decides about those.
  const s = auth.link ? await hello() : await Promise.race([hello(), early.then(g => g ? (auth.name = g[0].me.name, auth.role = g[0].me.role, "approved") : new Promise(() => {}))]);
  if (s !== "approved") return gate(s);
  gate.off = false;
  if (auth.role === "driver") return location.replace(ON_SHOP_PC ? "driver.html" : PUBLIC.driver);      // a driver's sign-in opens the driver page
  try { await refresh(await early); } catch (e) { return home || gate("offline"); }
  mounted = ""; shell(); show();
}
// One step back, for the swipe from the left edge in the iPhone app: close whatever is open on top, else the screen
// before. `trail` = the screens walked through in this visit, so it knows whether there is one to go back to.
const trail = [];
function noteHash() { const h = location.hash; if (!h.startsWith("#/")) return;
  if (trail.length > 1 && trail[trail.length - 2] === h) trail.pop(); else if (trail[trail.length - 1] !== h) trail.push(h); }
function goBack() {
  const m = [...document.querySelectorAll(".lightbox,.modal")].pop();
  if (m) return m.remove();                                                        // a photo or a question box
  const more = document.querySelector(".morebtn");
  if (more && more.parentElement.classList.contains("open")) return more.parentElement.classList.remove("open");      // the More sheet
  if (document.body.classList.contains("studio-on")) return hideStudio();
  if (route.order || route.customer) return closeDrawer();                         // an open order or customer
  if (route.view === "deliveries" && D.full) { D.full = false; return show(); }      // the full-screen map
  if (route.view === "deliveries" && D.pane === "draft") { D.pane = "queue"; return show(); }      // a route draft -> the queue (the draft is kept)
  if (route.view === "invoices" && IV.mode !== "list") return IV.mode === "form" && IV.edit && IV.cur ? (IV.f = null, IV.edit = null, IV.mode = "doc", show()) : invList();      // an invoice or its form -> all invoices
  if (route.view === "chat" && PHONE.matches && X.phone) { X.phone = ""; X.thread = null; X.files = []; return show(); }      // a conversation -> all texts
  if (trail.length > 1) return history.back();                                     // the screen before
  if (route.view !== "today") go("today");
}
addEventListener("hashchange", () => { if (/^#(k=|[\w-]{20,}$)/.test(location.hash)) return start();   // a personal link opened in a tab that is already open
  noteHash();
  if (!/\/[oc]\//.test(location.hash)) drawer.pushed = false;
  if (home) { if (!location.hash.includes("/o/")) detail = null; if (!location.hash.includes("/c/")) cust = null; show(); } });
addEventListener("keydown", e => {
  if (e.key === "Escape") { const m = document.querySelector(".lightbox,.modal"); if (m) m.remove(); else if (route.order || route.customer) closeDrawer(); }
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); document.getElementById("find").focus(); }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") { const f = document.getElementById("find"); if (f) { e.preventDefault(); f.focus(); f.select(); } }
});
// Copying text. The desktop app's window (pywebview) has no right-click menu of its own, so there a right-click on
// selected text offers our own "Copy". In a normal browser the browser's own menu is left alone. Ctrl+C works everywhere.
addEventListener("contextmenu", e => {
  const old = document.getElementById("copymenu"); if (old) old.remove();
  const s = String(getSelection() || "");
  if (!window.pywebview || !s.trim() || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  e.preventDefault();
  const b = el("button", { id: "copymenu", class: "copymenu", style: `left:${Math.min(e.clientX, innerWidth - 96)}px;top:${Math.min(e.clientY, innerHeight - 48)}px`, onclick: () => { copyText(s, "Text"); b.remove(); } }, "Copy");
  document.body.append(b);
});
addEventListener("pointerdown", e => { const m = document.getElementById("copymenu"); if (m && e.target !== m) m.remove(); }, true);
addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[role=button], tr[tabindex]")) { e.preventDefault(); e.target.click(); } });
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.id !== "find";
// What is on screen, as text: a refresh that brings nothing new must not redraw (a redraw under a finger stops the
// scroll and can move the page, which felt like the phone app "getting stuck").
const snap = () => JSON.stringify([home && [home.orders, home.sales, home.pending_devices, home.mode, home.today, home.drivers], chats, detail && { ...detail, readAt: 0 }]);
async function tick() {
  if (!home || document.visibilityState !== "visible" || busy || tick.on) return;
  const before = snap(); tick.on = true;
  try { await refresh(); if (route.order && !typing() && detailStale()) await loadDetail(); } catch (e) { return; } finally { tick.on = false; }
  if (typing()) return;
  if (snap() === before) return paintHealth();
  show();
}
setInterval(tick, 15000);
const waiting = o => o && o.burq && ["quote_wanted", "book_wanted"].includes(o.burq.state);
setInterval(() => { if (home && (waiting(detail) || home.orders.some(waiting))) tick(); }, 2500);     // a Burq price or booking is on its way: look often
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") document.title = "Orders · Blooming Treasure"; tick(); });

// ------------------------------------------------------------------------------------------ cards
const againWhy = o => [o.again.why, o.again.note].filter(Boolean).join(": ");      // why it is delivered again
const thumb = (u, w) => !safeUrl(u) ? "" : /[?&]width=\d+/.test(u) ? u.replace(/width=\d+/, "width=" + w) : u + (u.includes("?") ? "&" : "?") + "width=" + w;      // the store's picture, small
// The picture of an order (owner 2026-12-24): the shop's own newest photo of the REAL arrangement as soon as one is added
// (`o.bloom`, a private file: fetched once per visit, and already here for a photo added on this device); the picture
// from the website (or wherever the order came from) until then.
function realPic(img, path, fallback) {
  if (blobUrls.has(path)) { img.src = blobUrls.get(path); return img; }
  if (fallback) img.src = fallback;
  mediaUrl(path).then(u => { img.src = u; }).catch(() => {});      // not available: the store's picture stays
  return img;
}
function orderPic(o, w, cls) {
  const store = thumb(o.image, w);
  if (!o.bloom && !store) return null;
  const img = el("img", { class: cls + (o.bloom ? " real" : ""), alt: "", loading: "lazy", draggable: "false", ...(o.bloom ? {} : { src: store }) });
  return o.bloom ? realPic(img, o.bloom, store) : img;
}
function card(o, slim, drag) {
  const d = o.delivery, step = nextStep(o), bad = o.problem || o.issue || notOut(o), pic = orderPic(o, 120, "tkpic");
  if (slim) return el("div", { class: "tk slim", role: "button", tabindex: 0, onclick: () => openOrder(o.id) }, el("span", { class: "tags" }, chTag(o)), el("b", {}, el("span", { class: "nm" }, who(o) || o.buyer || "No name")), el("small", {}, [o.arrangement, o.fulfil === "pickup" && "pickup"].filter(Boolean).join(" · ")));
  return el("div", { class: "tk" + (bad ? " bad" : ""), "data-id": o.id, role: "button", tabindex: 0, onclick: () => openOrder(o.id),
      draggable: drag ? "true" : null, ondragstart: drag ? e => todayDrag(e, o) : null, ondragend: drag ? () => todayDrag(null) : null },
    el("div", { class: "tags" }, chTag(o), o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup"), o.tone === "quiet" && el("span", { class: "tag q" }, "Sympathy"), o.banner && el("span", { class: "tag bn" }, "Banner"),
      (o.problem || o.issue) && el("span", { class: "tag b" }, o.problem === "delayed" ? "Running late" : "Could not deliver"), notOut(o) && el("span", { class: "tag b" }, "Not out yet"), o.due_date && o.due_date < home.today && open_(o) && el("span", { class: "tag w" }, "Overdue"),
      el("span", { class: "when" }, [(T.day === "today" && o.due_date === home.today) || isDate(T.day) ? "" : dayLabel(o.due_date), o.due_window].filter(Boolean).join(" · "))),
    // owner 2026-11-30: the person first, highlighted; what they are getting under it
    // the store's picture (when there is one) sits beside the name and the arrangement, so the tags keep the full width
    (lines => pic ? el("div", { class: "tkhead" }, el("div", {}, lines), pic) : lines)([
      el("b", {}, el("span", { class: "nm" }, who(o) || o.buyer || "No name")),
      el("small", {}, [o.arrangement || "Order", [o.city, o.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · "))]),
    o.again && el("small", { class: "rdwhy" }, againWhy(o)),
    o.chat && o.chat.drv > 0 && el("small", {}, el("span", { class: "tag b" }, "Driver wrote")),
    el("small", {}, [shortNo(o), cardNote(o), bannerNote(o), o.media ? o.media + " file" + (o.media > 1 ? "s" : "") : ""].filter(Boolean).join(" · ")),
    d && el("small", {}, d.provider === "burq" ? "Burq courier" + (d.driver ? ": " + d.driver.split(" ")[0] : "") + (d.eta && o.status === "out" ? " · arriving " + fmtTime(d.eta) : "") : "Driver: " + d.driver),
    o.burq && o.burq.state === "quoted" && el("small", {}, el("span", { class: "tag w" }, "Burq price waiting for your OK")),
    step && el("div", { class: "acts" }, B(step[0], () => act(o, step[1]), "p s")));
}

// ------------------------------------------------------------------------------------------ Today
// T.day = "today" | "tomorrow" | "later" | a picked day ("2026-12-05"). A picked day also shows its finished orders,
// which the 15-second feed does not carry, so those are fetched for that one day (T.rows) and re-read with every refresh.
// T.view = board | list | prod (wide screens; kept per browser with T.noStats), T.win = one "due by" group alone.
const T = { day: "today", ch: "", ful: "", rows: [], got: "", view: "board", noStats: false, win: "", drag: null };
try { const k = JSON.parse(localStorage.getItem("loop_today") || "{}"); if (["board", "list", "prod"].includes(k.view)) T.view = k.view; T.noStats = k.noStats === true; } catch (e) { /* nothing kept */ }
const todayKeep = () => { try { localStorage.setItem("loop_today", JSON.stringify({ view: T.view, noStats: T.noStats })); } catch (e) { /* private window */ } };
// Dragging a card on the board = pressing its own next-step button: it can only be dropped on the column that step
// leads to (one step at a time, as the buttons go). "On its way" and "Delivered" ask first, because a customer is told.
const STEP_COL = { start: "preparing", ready: "ready", out: "out", delivered: "delivered" };
function todayDrag(e, o) {
  const cols = document.querySelectorAll(".cols .col");
  if (!e) { T.drag = null; cols.forEach(c => c.classList.remove("can", "no", "over")); return; }
  const step = nextStep(o), to = step && STEP_COL[step[1]] || null;
  T.drag = { id: o.id, to }; e.dataTransfer.setData("text/plain", o.id); e.dataTransfer.effectAllowed = "move";
  cols.forEach(c => { c.classList.toggle("can", c.dataset.st === to); c.classList.toggle("no", c.dataset.st !== to && c.dataset.st !== o.status); });
}
async function todayDrop(st) {
  const d = T.drag; todayDrag(null);
  const o = d && d.to === st && (home.orders.find(x => x.id === d.id) || T.rows.find(x => x.id === d.id)), step = o && nextStep(o);
  if (!step || STEP_COL[step[1]] !== st) return;
  if (["out", "delivered"].includes(step[1]) && !await ask(`${step[0]}: ${label(o)}?\n\nThis is the same as pressing "${step[0]}" on the card` + (["web", "phone"].includes(o.channel) ? ". Its buyer is told a few minutes later (Undo stops that)." : "."), "Yes")) return;
  act(o, step[1]);
}
function prodFull(on) { document.body.classList.toggle("prodfull", on); if (home && route.view === "today") views.today.update(); }
addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("prodfull") && !route.order && !document.querySelector(".modal,.lightbox")) prodFull(false); });
const isDate = v => /^\d{4}-\d\d-\d\d$/.test(v);
async function loadDay() {
  const d = T.day; if (!isDate(d)) return;
  try { const r = await call("dash_orders", { p_q: { by: "due", from: d, to: d, limit: 200 } }), sig = JSON.stringify(r.rows); if (T.day !== d) return;
    if (T.got === d && T.sig === sig) return;      // nothing new: no redraw under a finger
    T.rows = r.rows; T.got = d; T.sig = sig; }
  catch (e) { toast(e.message, true); }
  if (route.view === "today") views.today.update();
}
function pickDay(v) {
  const t = home.today; T.day = !v || v === t ? "today" : v === addDays(t, 1) ? "tomorrow" : v;
  if (isDate(T.day)) { T.got = ""; loadDay(); }
  show();
}
const views = {};
views.today = { title: "Today", mount(box) {
  this.h1 = el("h1", {}); this.stats = el("div", { class: "stats" }); this.attn = el("div", { class: "attn" }); this.board = el("div", { class: "cols" });
  this.days = el("div", { class: "chips" }); this.filters = el("div", { class: "row filters" });
  // "Pick a day" looks like the other chips; the real date box lies invisible on top of it, so a tap opens the
  // phone's / browser's own calendar. Made once: a redraw must not close an open calendar.
  this.pick = el("input", { type: "date", "aria-label": "Pick any day", onchange: e => pickDay(e.target.value), onclick: e => { try { e.target.showPicker(); } catch (x) { /* older browsers open it themselves */ } } });
  this.pickText = el("span", {}, "Pick a day");
  this.pickChip = el("label", { class: "chip daypick", title: "Pick any day" }, icon("today", 14), this.pickText, this.pick);
  this.vsw = el("div", { class: "seg2 tviews", role: "group", "aria-label": "How to show the orders" }); this.tl = el("div", { class: "tline" });
  this.numBtn = el("button", { class: "chip tnum", type: "button", onclick: () => { T.noStats = !T.noStats; todayKeep(); show(); } });
  this.ctl = el("div", { class: "row tctl" }, this.days, this.pickChip, el("div", { class: "grow" }), this.filters);
  this.sold = el("span", { class: "sold" }); this.seg = el("div", { class: "seg", role: "tablist", "aria-label": "Order stage" });
  box.append(el("div", { class: "headline thead" }, this.h1, this.sold, el("span", { class: "grow" }), this.numBtn, this.vsw), this.stats, this.attn, this.ctl, this.tl, this.seg, this.board);
}, update() {
  const t = home.today, picked = isDate(T.day) ? T.day : "", here = new Set(home.orders.map(o => o.id));
  const all = !picked ? home.orders : [...home.orders.filter(o => o.due_date === picked), ...(T.got === picked ? T.rows.filter(o => !here.has(o.id) && o.status !== "cancelled") : [])];
  const live = all.filter(open_), due = o => !o.due_date || o.due_date <= t;
  const inDay = o => picked ? true : T.day === "today" ? due(o) : T.day === "tomorrow" ? o.due_date === addDays(t, 1) : o.due_date > addDays(t, 1);
  const n = st => live.filter(o => o.status === st && inDay(o)).length, done = all.filter(o => o.status === "delivered" && (T.day === "today" || picked));
  const stat = (v, label, cls) => el("div", { class: "stat" + (cls ? " " + cls : "") }, el("b", {}, v), el("span", {}, label));
  const sales = home.sales ? Object.values(home.sales).reduce((a, b) => a + Number(b || 0), 0) : null;
  const long = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(iso.slice(0, 4) !== t.slice(0, 4) && { year: "numeric" }) });
  const phone = PHONE.matches;
  this.h1.textContent = phone ? (picked ? fmtDate(picked) : T.day === "tomorrow" ? "Tomorrow, " + fmtDate(addDays(t, 1)) : T.day === "later" ? "After tomorrow" : "Today, " + fmtDate(t))
    : picked ? long(picked) + (picked === addDays(t, -1) ? " (yesterday)" : "") : T.day === "tomorrow" ? "Tomorrow · " + long(addDays(t, 1)) : T.day === "later" ? "After tomorrow" : long(t);
  // Next to the date, in the room that was already there: how many deliveries and pickups the day has (finished ones
  // count too, cancelled ones do not), then what was sold today.
  const dayOrders = picked ? all.filter(o => o.status !== "cancelled") : [...live.filter(inDay), ...(T.day === "today" ? done : [])];
  const nd = dayOrders.filter(o => o.fulfil === "delivery").length, np = dayOrders.filter(o => o.fulfil === "pickup").length;
  this.sold.replaceChildren(...[(nd || np) ? el("span", {}, `${nd} ${nd === 1 ? "delivery" : "deliveries"} · ${np} ${np === 1 ? "pickup" : "pickups"}`) : null,
    T.day === "today" && sales != null ? el("span", {}, money(sales) + " sold") : null].filter(Boolean));
  if (document.activeElement !== this.pick) this.pick.value = picked;
  this.pickChip.classList.toggle("on", !!picked); this.pickText.textContent = picked ? fmtDate(picked) : "Pick a day";
  this.stats.replaceChildren(stat(n("received"), "To make"), stat(n("preparing"), "Being made"), stat(n("ready"), "Ready"), stat(n("out"), "On its way"),
    ...(T.day === "today" ? [stat(done.length, "Done today"), stat(live.filter(o => o.due_date === addDays(t, 1)).length, "For tomorrow"), sales != null && stat(money(sales), "Sold today", "wide")]
      : [(picked || T.day === "tomorrow") && stat(done.length, "Done"), stat(live.filter(inDay).length + done.length, picked && T.got !== picked ? "Orders (loading…)" : "Orders in all")]).filter(Boolean));
  this.rest(t, all, home.orders.filter(open_), inDay, picked, due);       // the warnings and chip counts always look at everything open
}, rest(t, all, live, inDay, picked, due) {
  loadSeen();
  const stuck = live.filter(notOut), late = live.filter(o => o.due_date && o.due_date < t), trouble = live.filter(o => o.problem || o.issue), h = health(), quotes = live.filter(o => o.burq && o.burq.state === "quoted");
  // One notice = what it says (a tap opens it) + "Seen" where it is about an order. Seen = known about, not solved: it
  // stays listed, quietly and behind the new ones, until the thing itself is fixed.
  const A = (text, fn, bad, keys, extra) => { const seen = isSeen(keys), by = seen && (SEEN.map[keys[0]] || {}).by;
    return el("div", { class: "an" + (seen ? " seen" : bad ? " bad" : "") }, el("button", { type: "button", class: "an-t", onclick: fn }, text, seen && el("small", {}, " · seen" + (by ? " by " + by : ""))), extra || null,
      keys && keys.length ? el("button", { type: "button", class: "an-s", title: seen ? "Show this as new again" : "I have seen this: keep it listed, quietly, until it is fixed", onclick: () => markSeen(keys, !seen) }, seen ? "Not seen" : "Seen") : null); };
  const notes = [
    h.late && A(`The shop PC has not sent orders for ${Math.round(Math.min(h.age("orders"), 999))} min. Is it on?`, systemBox, true),
    !h.late && h.hana && A("The Hana feed is behind: phone and walk-in orders may be missing.", systemBox),
    h.wireOut && A("The shop PC is signed out of Hana: wire messages are not read or sent from here, and finished deliveries are not marked in Hana. Tap for how to sign in again.", hanaSignBox, true),
    home.pending_devices > 0 && A(`${home.pending_devices} device${home.pending_devices > 1 ? "s" : ""} waiting for your approval`, () => go("team")),
    ...trouble.map(o => A(`${label(o)}: ${o.problem === "delayed" ? "running late" : "could not be delivered"}`, () => openOrder(o.id), true, [(o.problem === "delayed" ? "late:" : "failed:") + o.id])),
    ...home.orders.filter(o => o.wire && o.wire.unread > 0 && o.wire.last_in).map(o => A(`${label(o)}: the wire service answered: "${(o.wire.last_in.body || o.wire.last_in.title || "").slice(0, 90)}"`, () => openOrder(o.id), true)),
    ...home.orders.filter(o => o.chat && o.chat.drv > 0).map(o => A(`${(o.delivery && o.delivery.provider === "own" && o.delivery.driver || "The driver").split(" ")[0]} wrote about ${label(o)}: "${(o.chat.last || "").slice(0, 90)}"`, () => openOrder(o.id), true)),
    ...live.filter(burqDead).map(o => A(`${label(o)}: Burq's courier ${o.delivery.status === "provider_canceled" ? "cancelled" : "fell through"}. Open it to book another courier or give it to your driver`, () => openOrder(o.id), true, ["courier:" + o.id])),
    ...home.orders.filter(o => lateFor(o) && o.problem !== "delayed").map(o => A(`${label(o)} will be late: promised by ${hourName(deadline(o))}, the driver should reach it about ${fmtTime(o.delivery.eta)}`, () => openOrder(o.id), true, ["late:" + o.id],
      canTell(o) && el("button", { type: "button", class: "an-x", title: "Marks it Running late: the buyer gets the running-late message a few minutes later", onclick: () => tellLate(o) }, "Tell the customer"))),
    ...live.map(o => [o, leaveRisk(o)]).filter(x => x[1]).map(([o, r]) => A(`${label(o)} ${r.text}`, () => openOrder(o.id), r.bad, [r.key])),
    ...live.filter(noTime).map(o => A(`${label(o)}: a sympathy delivery with no time set. Check when the service is`, () => openOrder(o.id), false, ["notime:" + o.id])),
    stuck.length > 0 && A(`It is past ${LATE_HOUR - 12}pm and ${stuck.length} of today's deliveries ${stuck.length === 1 ? "has" : "have"} not gone out: ` + stuck.slice(0, 5).map(o => who(o) || ordNo(o.order)).join(", ") + (stuck.length > 5 ? "…" : ""),
      () => { T.day = "today"; T.ful = "delivery"; show(); }, true, stuck.map(o => "stuck:" + o.id)),
    late.length > 0 && A(`${late.length} overdue: ` + late.slice(0, 4).map(label).join(", ") + (late.length > 4 ? "…" : ""), () => { T.day = "today"; show(); }, false, late.map(o => "overdue:" + o.id)),
    ...quotes.map(o => A(`${label(o)}: Burq price ${money(o.burq.quote && o.burq.quote.fee)} ${o.burq.quote && o.burq.quote.hold ? "is in (nothing booked)" : "waiting for your OK"}`, () => openOrder(o.id), false, ["price:" + o.id]))].filter(Boolean);
  // Phones: the two most urgent notices, the rest behind one button, so the orders stay near the top of the screen.
  const rank = n => n.classList.contains("seen") ? 0 : n.classList.contains("bad") ? 2 : 1;
  notes.sort((a, b) => rank(b) - rank(a));
  const fold = PHONE.matches && notes.length > 3 && !T.allNotes;
  this.attn.replaceChildren(...(fold ? notes.slice(0, 2) : notes), notes.length > 3 && PHONE.matches && el("button", { type: "button", class: "moren", "aria-expanded": String(!fold), onclick: () => { T.allNotes = !T.allNotes; show(); } }, fold ? `+ ${notes.length - 2} more` : "Show fewer"));
  const cnt = id => live.filter(o => id === "today" ? due(o) : id === "tomorrow" ? o.due_date === addDays(t, 1) : o.due_date > addDays(t, 1)).length;
  const days = [["today", `Today (${cnt("today")})`], ["tomorrow", `Tomorrow (${cnt("tomorrow")})`], ["later", `Later (${cnt("later")})`]];
  const list = all.filter(o => (o.status === "delivered" ? T.day === "today" || picked : inDay(o)) && (!T.ch || o.channel === T.ch) && (!T.ful || o.fulfil === T.ful));
  const stages = Object.entries(ST).slice(0, 5), phone = PHONE.matches, narrow = NARROW.matches;
  this.seg.hidden = !narrow; this.stats.hidden = narrow || T.noStats; this.sold.hidden = !narrow && !T.noStats;
  this.numBtn.hidden = this.vsw.hidden = narrow;
  this.numBtn.textContent = T.noStats ? "Show numbers" : "Hide numbers"; this.numBtn.setAttribute("aria-pressed", String(T.noStats)); this.numBtn.title = "The row of big numbers above";
  this.vsw.replaceChildren(...[["board", "Board", "Five columns, one per stage"], ["list", "List", "Every order on one line, most urgent first"], ["prod", "Production", "What to make, large, for the work table"]].map(([v, text, tip]) =>
    el("button", { type: "button", "aria-pressed": String(T.view === v), title: tip, onclick: () => { T.view = v; todayKeep(); if (v !== "prod") document.body.classList.remove("prodfull"); show(); } }, text)));
  // ---- most urgent first: trouble, then the promised time, then orders with no time (never a guessed time)
  const hot = o => !!(open_(o) && (o.problem || o.issue || notOut(o) || (o.due_date && o.due_date < t)));
  const dueAt = o => deadline(o) || (windowRank(o) === 3 ? 9e15 : 8e15);
  const urg = (a, b) => (hot(b) - hot(a)) || dueAt(a) - dueAt(b) || String(a.placed_at || "").localeCompare(String(b.placed_at || ""));
  // ---- "Due": the open orders of this day grouped by the time they are promised for; a tap shows that group alone
  const winKey = o => { const by = deadline(o); return by ? "t" + by : (o.fulfil === "pickup" ? "p" : "w") + (o.due_window || ""); };
  const winName = o => { const by = deadline(o); return by ? "By " + hourName(by) : o.fulfil === "pickup" ? "Pickup" + (o.due_window ? " " + o.due_window : "") : o.due_window || "No time set"; };
  const wins = new Map();
  for (const o of list.filter(open_)) { const k = winKey(o), g = wins.get(k) || { k, name: winName(o), n: 0, todo: 0, at: dueAt(o), timed: !!deadline(o) }; g.n++; if (["received", "preparing"].includes(o.status)) g.todo++; wins.set(k, g); }
  if (T.win && !wins.has(T.win)) T.win = "";
  const shown = T.win ? list.filter(o => open_(o) && winKey(o) === T.win) : list;
  this.tl.hidden = phone || wins.size < 2;
  this.tl.replaceChildren(el("span", { class: "dc-al" }, "Due"), ...[...wins.values()].sort((a, b) => a.at - b.at || a.name.localeCompare(b.name)).map(g =>
    el("button", { class: "tl-c" + (g.timed ? " timed" : ""), type: "button", "aria-pressed": String(T.win === g.k), title: T.win === g.k ? "Show every order again" : "Show only these orders",
      onclick: () => { T.win = T.win === g.k ? "" : g.k; show(); } }, el("b", {}, g.name), el("span", {}, `${g.n} order${g.n === 1 ? "" : "s"} · ${g.todo ? g.todo + " still to make" : "all made"}`))));
  if (!phone) {
    this.days.replaceChildren(...chipRow(days, () => T.day, v => T.day = v).childNodes);
    this.filters.hidden = false;
    this.filters.replaceChildren(chipRow([["", "All"], ...Object.entries(CH)], () => T.ch, v => T.ch = v), chipRow([["", "Both"], ["delivery", "Delivery"], ["pickup", "Pickup"]], () => T.ful, v => T.ful = v));
  }
  if (!narrow && T.view === "list") {      // every order on one line
    const lrow = o => { const step = nextStep(o), d = o.delivery, by = open_(o) && deadline(o);
      return el("div", { class: "tk trow" + (hot(o) ? " bad" : ""), "data-id": o.id, role: "button", tabindex: 0, onclick: () => openOrder(o.id) },
        el("span", { class: "dq-t" + (by ? " timed" : !open_(o) || o.due_window || o.fulfil === "pickup" ? "" : " none") }, !open_(o) ? (o.delivered_at ? fmtTime(o.delivered_at) : "Done") : by ? "By " + hourName(by) : o.due_window || (o.fulfil === "pickup" ? "Pickup" : "No time set")),
        el("span", { class: "tr-n" }, el("b", {}, who(o) || o.buyer || "No name"), el("small", {}, [o.arrangement || "Order", [o.city, o.zip].filter(Boolean).join(" "), shortNo(o)].filter(Boolean).join(" · "))),
        el("span", { class: "tags" }, chTag(o), o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup"), o.tone === "quiet" && el("span", { class: "tag q" }, "Sympathy"), o.banner && el("span", { class: "tag bn" }, "Banner"),
          (o.problem || o.issue) && el("span", { class: "tag b" }, o.problem === "delayed" ? "Running late" : "Could not deliver"), notOut(o) && el("span", { class: "tag b" }, "Not out yet"), cardTodo(o) && open_(o) && el("span", { class: "tag w" }, "Card not written")),
        stPill(o), el("small", { class: "tr-d" }, d ? (d.provider === "burq" ? "Burq courier" : (d.driver || "Driver").split(" ")[0]) : o.fulfil === "delivery" && open_(o) ? "No driver" : ""),
        step ? B(step[0], () => act(o, step[1]), "p s") : el("span", {})); };
    const todo = shown.filter(open_).sort(urg), done = shown.filter(o => !open_(o));
    this.board.className = "tlist";
    this.board.replaceChildren(...(todo.length || done.length ? [...todo.map(lrow), done.length && el("h3", { class: "dq-h" }, T.day === "today" ? "Done today" : "Done", el("span", {}, done.length)), ...done.map(lrow)] : [el("div", { class: "empty" }, "No orders here.")]).filter(Boolean));
    return;
  }
  if (!narrow && T.view === "prod") {      // what to make, large: for a screen by the work table
    const make = shown.filter(o => ["received", "preparing"].includes(o.status)).sort((a, b) => (b.status === "preparing") - (a.status === "preparing") || urg(a, b)), full = document.body.classList.contains("prodfull");
    const pcard = o => { const step = nextStep(o), by = deadline(o), pic = orderPic(o, 360, "ppic"), items = (o.items && o.items.length ? o.items : [{ name: o.arrangement || "Order", qty: 1 }]).filter(it => !/^(tip|gratuity)$/i.test(String(it.name || "").trim()));
      return el("div", { class: "pcard" + (pic ? "" : " nopic") + (o.status === "preparing" ? " on" : "") + (hot(o) ? " bad" : ""), "data-id": o.id, role: "button", tabindex: 0, onclick: () => openOrder(o.id) },
        pic,
        el("div", { class: "pm" },
          el("div", { class: "tags" }, el("span", { class: "dq-t" + (by ? " timed" : o.due_window || o.fulfil === "pickup" ? "" : " none") }, by ? "By " + hourName(by) : o.due_window || (o.fulfil === "pickup" ? "Pickup" : "No time set")), stPill(o), chTag(o),
            o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup"), o.tone === "quiet" && el("span", { class: "tag q" }, "Sympathy"), o.banner && el("span", { class: "tag bn" }, o.banner.printed ? "Banner printed ✓" : "Banner: " + (o.banner.text || "see notes")),
            o.due_date && o.due_date !== t && el("span", { class: "tag w" }, dayLabel(o.due_date)), notOut(o) && el("span", { class: "tag b" }, "Not out yet")),
          items.map(it => el("b", { class: "pit" }, Number(it.qty) > 1 ? it.qty + " × " : "", itemName(it.name))),
          el("small", {}, [who(o) && "for " + who(o), shortNo(o), [o.city, o.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · ")),
          o.again && el("small", { class: "rdwhy" }, againWhy(o)),
          o.card_text && el("div", { class: "quote" }, o.card_text), o.card && !noSrc(o) && el("small", { class: o.card_written ? "sub" : "tag w" }, o.card_written ? "Card written " + fmtTime(o.card_written) : "Card not written yet"),
          o.instructions && el("small", {}, el("b", {}, "Instructions: "), o.instructions),
          step && el("div", { class: "acts" }, B(step[0], () => act(o, step[1]), "p"))));
    };
    this.board.className = "tprod";
    this.board.replaceChildren(el("div", { class: "row tprod-h" }, el("b", {}, `${make.length} to make`), el("span", { class: "sub" }, `${make.filter(o => o.status === "preparing").length} being made · ${shown.filter(o => o.status === "ready").length} ready · ${make.filter(cardTodo).length} cards still to write`),
        el("span", { class: "grow" }), B(full ? "Leave full screen" : "Full screen", () => prodFull(!full), "s q", { title: full ? "Show the sidebar and the top bar again (Esc)" : "Hide the sidebar and the top bar: for a screen by the work table" })),
      make.length ? el("div", { class: "tprod-g" }, make.map(pcard)) : el("div", { class: "card empty" }, "Nothing left to make" + (T.day === "today" ? " today." : ".")));
    return;
  }
  if (!narrow) {      // the board: five columns, most urgent first; a card can be dragged to its next column
    this.board.className = "cols";
    this.board.replaceChildren(...stages.map(([st, label]) => { const xs = shown.filter(o => o.status === st); if (st !== "delivered") xs.sort(urg);
      return el("section", { class: "col", "data-st": st, ondragover: e => { if (T.drag && T.drag.to === st) { e.preventDefault(); e.currentTarget.classList.add("over"); } }, ondragleave: e => e.currentTarget.classList.remove("over"),
          ondrop: e => { e.preventDefault(); todayDrop(st); } },
        el("h2", {}, st === "delivered" ? (T.day === "today" ? "Done today" : "Done") : label, el("span", {}, xs.length)), xs.length ? xs.map(o => card(o, st === "delivered", st !== "delivered" && !busy)) : el("div", { class: "empty" }, "Nothing here")); }));
    return;
  }
  // Phone: the day is one small menu, the filters hide behind one button, the five stages are one bar that is also the
  // column picker, and the chosen stage's orders fill the rest of the screen as one list (no sideways board).
  // Tablets and small laptops (up to 1199px) keep the chips but use the same stage bar + list.
  const used = (T.ch ? 1 : 0) + (T.ful ? 1 : 0);
  if (phone) this.days.replaceChildren(select(picked ? [...days, [picked, fmtDate(picked)]] : days, T.day, v => { T.day = v; show(); }, "Day"),
    el("button", { class: "chip", type: "button", "aria-pressed": String(!!(T.showF || used)), onclick: () => { T.showF = !T.showF; show(); } }, used ? `Filters (${used})` : "Filters"));
  if (phone) this.filters.hidden = !(T.showF || used);
  if (phone) this.filters.replaceChildren(
    select([["", "All order types"], ...Object.entries(CH)], T.ch, v => { T.ch = v; show(); }, "Order type"),
    select([["", "Delivery + pickup"], ["delivery", "Delivery only"], ["pickup", "Pickup only"]], T.ful, v => { T.ful = v; show(); }, "Delivery or pickup"));
  const by = st => list.filter(o => o.status === st);
  if (!T.colSet || !T.col) T.col = (stages.find(([st]) => st !== "delivered" && by(st).length) || stages.find(([st]) => by(st).length) || stages[0])[0];     // until a stage is tapped: the first one with work in it
  const SHORT = { received: "To make", preparing: "Making", ready: "Ready", out: "On way", delivered: "Done" };
  this.seg.replaceChildren(...stages.map(([st, full]) => el("button", { type: "button", role: "tab", "aria-selected": String(T.col === st), "aria-label": `${full}: ${by(st).length}`, onclick: () => { T.col = st; T.colSet = true; show(); } },
    el("b", {}, by(st).length), el("span", {}, phone ? SHORT[st] : full))));
  const xs = by(T.col); if (T.col !== "delivered") xs.sort(urg);
  this.board.className = "plist";
  this.board.replaceChildren(...(xs.length ? xs.map(o => card(o, T.col === "delivered")) : [el("div", { class: "empty" }, ({ received: "Nothing to make", preparing: "Nothing being made", ready: "Nothing ready", out: "Nothing on its way", delivered: "Nothing done yet" })[T.col] + (T.day === "today" ? " today." : "."))]));
} };

// ------------------------------------------------------------------------------------------ Prep sheet (what to make, on screen only)
const P = { day: "today" };
views.prep = { title: "Prep sheet", mount(box) {
  this.ctl = el("div", { class: "row" }); this.sum = el("div", { class: "card" }); this.list = el("div", { class: "preps" });
  box.append(el("h1", {}, "Prep sheet"), this.ctl, this.sum, this.list);
}, update() {
  const t = home.today, day = addDays(t, 1), isMake = o => ["received", "preparing"].includes(o.status);
  const xs = home.orders.filter(o => o.status !== "cancelled" && (P.day === "today" ? (open_(o) ? !o.due_date || o.due_date <= t : true) : o.due_date === day));
  const todo = xs.filter(isMake).sort((a, b) => (b.status === "preparing") - (a.status === "preparing")), made = xs.filter(o => !isMake(o));
  const lines = o => o.items && o.items.length ? o.items : [{ name: o.arrangement || "Order", qty: 1 }];
  const tally = {}; for (const o of todo) for (const it of lines(o)) tally[it.name] = (tally[it.name] || 0) + (Number(it.qty) || 1);
  this.ctl.replaceChildren(chipRow([["today", "Today"], ["tomorrow", "Tomorrow"]], () => P.day, v => P.day = v),
    el("span", { class: "sub" }, `${todo.length} to make · ${made.length} already made · ${todo.filter(o => o.card && !o.card_written).length} cards still to write`));
  this.sum.replaceChildren(el("h2", {}, "Everything to make"), todo.length ? el("div", { class: "tags wraps" }, Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([name, n]) => el("span", { class: "tag" }, `${n} × `, itemName(name))))
    : el("div", { class: "empty" }, P.day === "today" ? "Nothing left to make today." : "Nothing to make for tomorrow yet."));
  const row = o => { const step = nextStep(o);
    return el("div", { class: "card prep" + (o.status === "preparing" ? " on" : "") },
      el("div", { class: "tags" }, chTag(o), stPill(o), o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup"), o.tone === "quiet" && el("span", { class: "tag q" }, "Sympathy"),
        o.banner && el("span", { class: "tag bn" }, o.banner.printed ? "Banner printed ✓" : "Banner: " + (o.banner.text || "see notes")), notOut(o) && el("span", { class: "tag b" }, "Not out yet"),
        el("span", { class: "when" }, [o.due_date !== t && P.day === "today" ? dayLabel(o.due_date) : "", o.due_window].filter(Boolean).join(" · ")),
        el("span", { class: "grow" }), el("span", { class: "acts" }, step && B(step[0], () => act(o, step[1]), "p s"), B("Open", () => openOrder(o.id), "q s"))),
      lines(o).map(it => el("b", {}, Number(it.qty) > 1 ? it.qty + " × " : "", itemName(it.name))),
      el("small", {}, [ordNo(o.order), who(o) && "for " + who(o), [o.city, o.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · ")),
      o.again && el("small", { class: "rdwhy" }, againWhy(o)),
      o.card_text && el("div", { class: "quote" }, o.card_text), o.card && !noSrc(o) && el("small", { class: o.card_written ? "sub" : "tag w" }, o.card_written ? "Card written " + fmtTime(o.card_written) : "Card not written yet"),
      o.instructions && el("small", {}, el("b", {}, "Instructions: "), o.instructions)); };
  this.list.replaceChildren(...todo.map(row), made.length ? el("section", { class: "col" }, el("h2", {}, "Already made", el("span", {}, made.length)), made.map(o => card(o, true))) : "");
} };

// ------------------------------------------------------------------------------------------ Texts (two-way, with pictures)
// The shop PC carries texts between Twilio and the database (loop/chat.py); this screen only reads and queues them.
let chats = null;
const X = { phone: "", thread: null, files: [], busy: false, q: "", draft: "" };
// Quick replies: ready-made lines that are PUT IN THE BOX, never sent by themselves. Kept on this device; "{name}" becomes
// the person's first name when the shop knows it. Conversation only: never an offer, never a review ask.
const QUICK_DEFAULT = ["Hi {name}, this is Blooming Treasure. How can we help?", "Could you send a photo of what you have in mind?", "Thank you! We have it and will take care of it.",
  "Your flowers are being made now.", "We are open 9am to 6pm, 7 days. You can also call us at (443) 930-5040."];
function quickList() { try { const v = JSON.parse(localStorage.getItem("loop_quick")); if (Array.isArray(v) && v.length) return v.filter(x => typeof x === "string" && x.trim()).slice(0, 12); } catch (e) {} return QUICK_DEFAULT; }
function quickEdit() {
  const ta = el("textarea", { class: "in", rows: 9, style: "width:100%", "aria-label": "Quick replies, one per line" }); ta.value = quickList().join("\n");
  const keep = v => { try { v ? localStorage.setItem("loop_quick", JSON.stringify(v)) : localStorage.removeItem("loop_quick"); } catch (e) {} m.remove(); if (route.view === "chat") views.chat.update(); };
  const m = modal("Quick replies", el("p", { class: "sub", style: "margin:0 0 10px" }, "One reply per line, twelve at most. Write {name} where the person's first name should go. A tap puts the line in the box: nothing is sent until you press Send. They are kept on this device."),
    ta, el("div", { class: "acts", style: "margin-top:12px" }, B("Save", () => keep(ta.value.split("\n").map(x => x.trim().slice(0, 300)).filter(Boolean).slice(0, 12)), "p"), B("Back to the standard ones", () => keep(null), "q"), B("Cancel", () => m.remove(), "q")));
  ta.focus();
}
async function loadThread() {
  if (!X.phone) return;
  const t = await call("dash_chat", { p_phone: X.phone });
  if (t.phone === X.phone) { X.thread = t; if (route.view === "chat") views.chat.update(); }
}
// Text somebody who has never texted the shop and has no order: allowed only when they ASKED to be texted (the tick),
// which the database records with who ticked it (dash_chat_invite). Their first text ends with the STOP line.
function newText() {
  const tel = el("input", { class: "in", type: "tel", inputmode: "tel", autocomplete: "off", placeholder: "Mobile number, e.g. 443 555 0123", "aria-label": "Mobile number" });
  const name = el("input", { class: "in", autocomplete: "off", placeholder: "Their name (optional)", "aria-label": "Their name" });
  const ok = el("input", { type: "checkbox", id: "nt-ok" });
  const start = async () => {
    const ph = usPhone(tel.value);
    if (!ph) { tel.focus(); return toast("Type the 10-digit mobile number", true); }
    if (!ok.checked) return toast("Tick the box first: only text someone who asked you to", true);
    try { await call("dash_chat_invite", { p_phone: ph, p_name: name.value.trim() }); m.remove(); openChat(ph); } catch (e) { toast(e.message, true); }
  };
  const m = modal("Text a new number",
    el("p", { class: "sub", style: "margin:0 0 12px" }, "For someone who is not in the system yet: for example a caller who wants to send you a photo of what to make."),
    el("div", { style: "display:grid;gap:10px" }, tel, name,
      el("label", { for: "nt-ok", style: "display:flex;gap:10px;align-items:flex-start;line-height:1.35;cursor:pointer" }, ok, el("span", {}, "They asked me to text them at this number")),
      el("small", { class: "sub" }, "Their first text ends with “Reply STOP to opt out.” Order updates and offers are not switched on by this.")),
    el("div", { class: "acts", style: "margin-top:14px" }, B("Start texting", start, "p"), B("Cancel", () => m.remove(), "q")));
  tel.addEventListener("keydown", e => { if (e.key === "Enter") start(); });
  tel.focus();
}
function openChat(phone) {
  X.phone = phone; X.thread = null; X.files = [];
  if (route.view === "chat" && !route.order && !route.customer) { views.chat.update(); loadThread().catch(e => toast(e.message, true)); } else go("chat");
}
setInterval(async () => {       // the Texts screen looks for new texts every 5 seconds, and redraws only when there is something new
  if (!(home && route.view === "chat" && document.visibilityState === "visible" && !X.busy)) return;
  const before = JSON.stringify([chats, X.thread]), ph = X.phone;
  try { const [c, t] = await Promise.all([call("dash_chats"), ph ? call("dash_chat", { p_phone: ph }) : null]); chats = c; if (t && t.phone === X.phone) X.thread = t; } catch (e) { return; }
  if (route.view === "chat" && JSON.stringify([chats, X.thread]) !== before) show();
}, 5000);
views.chat = { title: "Texts", mount(box) {
  this.key = ""; this.note = el("p", { class: "sub" }); this.list = el("div", { class: "threads" }); this.head = el("div", { class: "chead" }); this.msgs = el("div", { class: "msgs" }); this.chosen = el("div", { class: "acts" });
  // Desktop: Enter sends. Phones: Enter makes a new line and only the Send button sends (no half-written text goes out by accident).
  this.text = el("textarea", { class: "in grow", rows: 2, "aria-label": "Text to send", onkeydown: e => { if (e.key === "Enter" && !e.shiftKey && !PHONE.matches) { e.preventDefault(); this.send(); } } });
  this.photos = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true, onchange: () => { X.files = X.files.concat([...this.photos.files]).slice(0, 5); this.photos.value = ""; this.update(); } });
  this.sendBtn = el("button", { class: "btn p", type: "button", onclick: () => this.send() }, "Send");
  this.quick = el("div", { class: "quick", role: "group", "aria-label": "Quick replies" }); this.ctx = el("aside", { class: "cpane", "aria-label": "About this person" });
  this.find = el("input", { class: "in", type: "search", placeholder: "Search texts: name, number or words", "aria-label": "Search conversations", value: X.q, oninput: () => { X.q = this.find.value; this.update(); } });
  this.bar = el("div", { class: "composer" }, this.quick, this.chosen, el("div", { class: "row" }, el("button", { class: "btn q picbtn", type: "button", title: "Add up to 5 pictures", "aria-label": "Add pictures", onclick: () => this.photos.click() }, icon("camera", 16), el("span", {}, " Picture")), this.text, this.sendBtn), this.photos);
  const openNum = () => { const d = num.value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); if (d.length !== 10) return toast("Type the 10-digit mobile number", true); num.value = ""; openChat("+1" + d); };
  const num = el("input", { class: "in grow", type: "tel", placeholder: "Text a number, e.g. 443 555 0123", "aria-label": "Mobile number to text", onkeydown: e => e.key === "Enter" && openNum() });
  // "+ New text": a number that is not in the system yet, e.g. a caller who wants to send a photo of what to make (owner 2026-12-03)
  this.h1 = el("div", { class: "headline" }, el("h1", {}, "Texts"), el("button", { class: "btn p", type: "button", "aria-label": "Text a new number", onclick: newText }, "+ New text"));
  this.box = el("div", { class: "chat" }, el("div", { class: "tcol" }, el("div", { class: "row numrow" }, num, el("button", { class: "btn q", type: "button", onclick: openNum }, "Open")), this.find, this.list), el("div", { class: "pane" }, this.head, this.msgs, this.bar), this.ctx);
  box.append(this.h1, this.note, this.box);
  if (X.phone) loadThread().catch(e => toast(e.message, true));
}, async send() {
  const body = this.text.value.trim();
  if (X.busy || !X.phone || (!body && !X.files.length)) return;
  X.busy = true; this.sendBtn.disabled = true; this.sendBtn.textContent = "Sending…";
  try {
    const id = crypto.randomUUID(), media = [];
    for (const [i, f] of X.files.entries()) { await put(`chat/${id}/${i}.jpg`, await shrink(f), "image/jpeg"); media.push({ path: `chat/${id}/${i}.jpg`, type: "image/jpeg" }); }
    await call("dash_chat_send", { p_phone: X.phone, p_body: body, p_media: media, p_id: id });
    this.text.value = ""; X.files = []; await loadThread();
  } catch (e) { toast("Not sent: " + e.message, true); }
  X.busy = false; this.sendBtn.disabled = false; this.sendBtn.textContent = "Send"; this.update();
}, update() {
  if (!this.list) return;
  if (X.draft && X.phone) { if (!this.text.value.trim()) this.text.value = X.draft; X.draft = ""; }      // e.g. the tracking link from an order: put in the box, never sent by itself
  const full = !!X.phone && PHONE.matches;      // phones: the open conversation takes the whole screen
  this.box.classList.toggle("open", full); this.h1.hidden = this.note.hidden = full;
  this.text.placeholder = PHONE.matches ? "Type a text" : "Type a text. Enter sends, Shift+Enter makes a new line.";
  const live = home.beats.chat && (new Date(home.now) - new Date(home.beats.chat.at)) < 5 * 60000;
  this.note.textContent = chats && chats.number ? `Customers text the shop at ${phoneNice(chats.number)}. ` + (live ? "Texts arrive here within seconds." : "The shop PC is not carrying texts right now: is it on?")
    : "Texting is not connected yet (the Twilio number is still being set up). Nothing can be sent or received.";
  const all = chats ? chats.threads : [], q = X.q.trim().toLowerCase(), dg = q.replace(/\D/g, "");
  const ts = !q ? all : all.filter(t => (t.name || "").toLowerCase().includes(q) || (dg.length >= 3 && String(t.phone).replace(/\D/g, "").includes(dg)) || (t.last_body || "").toLowerCase().includes(q));
  this.find.hidden = all.length < 4 && !q;
  this.list.replaceChildren(...(ts.length ? ts.map(t => el("button", { class: "thread" + (t.phone === X.phone ? " on" : ""), type: "button", onclick: () => openChat(t.phone) },
    el("b", {}, t.name || phoneNice(t.phone)), t.unread ? el("i", {}, t.unread) : el("time", {}, ago(t.last_at)), el("small", {}, (t.last_dir === "out" ? "You: " : "") + t.last_body)))
    : [el("div", { class: "empty" }, q ? "No conversation matches “" + X.q.trim() + "”." : "No texts yet.")]));
  this.bar.hidden = !X.phone || !!(X.thread && X.thread.phone === X.phone && X.thread.stopped);      // a number that replied STOP cannot be texted: no typing box
  this.chosen.hidden = !X.files.length;
  this.chosen.replaceChildren(...X.files.map((f, i) => el("span", { class: "tag" }, f.name.slice(0, 24), " ", el("button", { type: "button", class: "x", "aria-label": "Remove picture", onclick: () => { X.files.splice(i, 1); this.update(); } }, "×"))));
  const t = X.thread, mine = t && t.phone === X.phone ? t : null, three = !!X.phone && !NARROW.matches;      // from 1200px: a third column about the person
  this.box.classList.toggle("three", three);
  const first = mine && mine.name && !/\(team\)/.test(mine.name) && /^[A-Za-z]/.test(mine.name) ? mine.name.split(/\s+/)[0] : "";
  const fill = line => first ? line.replace("{name}", first) : line.replace(/\s*\{name\}/, "");
  const put = line => { const v = fill(line); this.text.value = this.text.value.trim() ? this.text.value.replace(/\s*$/, " ") + v : v; this.text.focus(); };
  // PC: the lines as chips that wrap. Phones: one button that opens them as a list (five chips would not fit).
  const pickQuick = () => { const m = modal("Quick replies", el("div", { class: "qlist" }, quickList().map(line => el("button", { class: "btn q", type: "button", onclick: () => { m.remove(); put(line); } }, fill(line)))),
    el("div", { class: "acts" }, B("Change these", () => { m.remove(); quickEdit(); }, "q"), B("Close", () => m.remove(), "q"))); };
  this.quick.replaceChildren(...(PHONE.matches ? [el("button", { class: "chip", type: "button", onclick: pickQuick }, "Quick replies")]
    : [...quickList().map(line => el("button", { class: "chip", type: "button", title: line, onclick: () => put(line) }, fill(line))), el("button", { class: "chip qe", type: "button", "aria-label": "Change the quick replies", onclick: quickEdit }, "Edit")]));
  const state = t0 => t0.stopped ? el("span", { class: "tag b" }, "Replied STOP: cannot be texted") : !t0.can_text ? el("span", { class: "tag w" }, "Has not texted the shop or agreed to texts yet") : "";
  this.ctx.replaceChildren(...(!three ? [] : !mine ? [el("div", { class: "center" }, "Opening…")] : [
    el("b", { class: "cp-n" }, mine.name || "Not in the system yet"), el("span", { class: "sub" }, phoneNice(X.phone)),
    mine.stopped || !mine.can_text ? state(mine) : el("span", { class: "tag g" }, "Can be texted"),
    el("div", { class: "acts" }, el("a", { class: "btn s q", href: "tel:" + X.phone }, icon("phone", 15), " Call"), mine.customer_id ? B("Customer page", () => openCustomer(mine.customer_id), "s q") : ""),
    el("h3", {}, "Their orders"),
    ...(mine.orders.length ? mine.orders.map(o => el("button", { class: "cp-o", type: "button", onclick: () => openOrder(o.id) },
      el("span", {}, el("b", {}, ordNo(o.order)), el("i", {}, ST[o.status] || o.status)), el("small", {}, [o.arrangement, dayLabel(o.due_date)].filter(Boolean).join(" · "))))
      : [el("span", { class: "sub" }, mine.customer_id ? "No order with this number yet." : "No order and no customer record with this number.")])]));
  if (!X.phone) { this.head.replaceChildren(el("span", { class: "sub" }, "Pick a conversation on the left, or type a number to open one.")); this.msgs.replaceChildren(); this.key = ""; return; }
  this.head.replaceChildren(PHONE.matches && el("button", { class: "btn s q", type: "button", onclick: () => { X.phone = ""; X.thread = null; X.files = []; show(); } }, icon("back", 15), " All texts"),
    el("b", {}, (t && t.name) || phoneNice(X.phone)), t && t.name ? el("small", { class: "sub" }, phoneNice(X.phone)) : "",
    ...(three ? [] : [el("a", { class: "btn s q", href: "tel:" + X.phone }, icon("phone", 15), " Call"), t && t.customer_id ? B("Customer", () => openCustomer(t.customer_id), "s q") : "",
      ...(t ? t.orders.map(o => B(`${ordNo(o.order)} · ${ST[o.status] || o.status}`, () => openOrder(o.id), "s q", { title: [o.arrangement, dayLabel(o.due_date)].filter(Boolean).join(" · ") })) : [])]),
    t ? state(t) : "");
  const key = X.phone + "|" + (t ? t.messages.map(m => m.id + m.state).join() : "…");
  if (key === this.key) return;
  this.key = key;
  this.msgs.replaceChildren(...(!t ? [el("div", { class: "center" }, "Opening…")] : t.messages.length ? t.messages.map(m => { const box = el("div", { class: "msg " + m.dir + (m.state === "failed" ? " failed" : "") });
    for (const f of m.media || []) { if (!/^image\//.test(f.type) || /heic/.test(f.type)) { box.append(el("small", {}, "Attachment the dashboard cannot show (" + f.type + ")")); continue; }
      const img = el("img", { alt: "Picture", onclick: () => viewMedia({ path: f.path, kind: "text", at: m.at, type: "photo" }) }); box.append(img); mediaUrl(f.path).then(u => { img.src = u; }).catch(() => {}); }
    box.append(m.body, el("small", {}, [fmtStamp(m.at), m.dir === "out" && m.by, m.dir === "out" && ({ queued: "waiting for the shop PC", sending: "sending", sent: "sent", delivered: "delivered", failed: "NOT sent: " + (m.error || "failed") })[m.state]].filter(Boolean).join(" · ")));
    return box; }) : [el("div", { class: "empty" }, "No texts with this number yet.")]));
  this.msgs.scrollTop = this.msgs.scrollHeight;
} };

// ------------------------------------------------------------------------------------------ Orders (search + history)
const O = { q: "", channel: "", status: "", fulfil: "", range: "30", by: "due", from: "", to: "", rows: [], total: 0, sum: 0, loading: false };
function orderQuery(extra) {
  const t = home.today, r = O.range, digits = O.q.replace(/\D/g, "");
  const from = r === "custom" ? O.from : r === "all" ? "" : r === "today" ? t : r === "next" ? t : addDays(t, -Number(r)), to = r === "custom" ? O.to : r === "next" ? addDays(t, 30) : r === "all" ? "" : r === "today" ? t : O.by === "due" ? addDays(t, 30) : t;
  return { q: /^\s*#\s*\d+\s*$/.test(O.q) ? digits : /^[\d\s().+-]{7,}$/.test(O.q) ? digits.slice(-10) : O.q, channel:      // "#4851" = the short order number
 O.channel, status: O.status, fulfil: O.fulfil, by: O.by, from, to, ...extra };
}
async function loadOrders(more) {
  O.loading = true; views.allorders.update();
  try { const r = await call("dash_orders", { p_q: orderQuery({ limit: 60, offset: more ? O.rows.length : 0 }) }); O.rows = more ? O.rows.concat(r.rows) : r.rows; O.total = r.total; O.sum = r.sum; }
  catch (e) { toast(e.message, true); }
  O.loading = false; if (route.view === "allorders") views.allorders.update();
}
async function exportCsv() {
  const rows = []; let off = 0;
  for (;;) { const r = await call("dash_orders", { p_q: orderQuery({ limit: 200, offset: off, export: true }) }); rows.push(...r.rows); off += 200; if (off >= r.total || off >= 5000) break; }
  const cols = [["Order", o => o.order], ["Channel", o => CH[o.channel]], ["Type", o => o.fulfil], ["Status", o => o.status], ["Due", o => o.due_date], ["Placed", o => (o.placed_at || "").slice(0, 16)], ["Buyer", o => o.buyer],
    ["Recipient", o => who(o)], ["Address", o => o.recipient && o.recipient.address], ["City", o => o.city], ["ZIP", o => o.zip], ["Arrangement", o => o.arrangement], ["Total", o => o.total]];
  const csv = [cols.map(c => c[0]), ...rows.map(o => cols.map(c => c[1](o)))].map(r => r.map(v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = el("a", { href: URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })), download: `orders-${home.today}.csv` }); document.body.append(a); a.click(); a.remove();
  toast(`Saved ${rows.length} orders`);
}
const shortNo = o => ordNo(o.order);
function orderList(rows, withDay) {       // phones
  return el("div", { class: "olist" }, rows.map(o => el("button", { class: "orow" + (o.problem || o.issue ? " bad" : ""), type: "button", onclick: () => openOrder(o.id) },
    el("span", { class: "l1" }, el("b", {}, who(o) || o.buyer || "No name"), el("i", {}, money(o.total))),
    el("span", { class: "l2" }, el("span", {}, o.arrangement || "Order"), el("i", {}, [withDay && dayLabel(o.due_date), o.due_window && o.due_window.split(",")[0]].filter(Boolean).join(" · "))),
    el("span", { class: "l3" }, chTag(o), stPill(o), o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup"), o.banner && el("span", { class: "tag bn" }, "Banner"),
      (o.problem || o.issue) && el("span", { class: "tag b" }, o.problem === "delayed" ? "Late" : "Not delivered"),
      el("i", {}, [shortNo(o), [o.city, o.zip].filter(Boolean).join(" ")].filter(Boolean).join(" · "))))));
}
// One phone row: a bold first line with something at its right end, a quieter second line, an optional third.
const prow = (cls, onclick, l1, r1, l2, r2, l3) => el(onclick ? "button" : "div", { class: "orow " + cls, type: onclick && "button", onclick },
  el("span", { class: "l1" }, el("b", {}, l1), el("i", {}, r1)), el("span", { class: "l2" }, el("span", {}, l2), el("i", {}, r2)), l3 && el("span", { class: "l3t" }, l3));
// Orders screen, "by delivery day": one heading per delivery day, the newest day at the top.
const dayHead = (day, n) => (day ? (day === home.today ? "Today · " : day === addDays(home.today, 1) ? "Tomorrow · " : "") + new Date(day + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) : "No delivery day") + ` · ${n} order${n === 1 ? "" : "s"}`;
function byDay(rows) { const g = []; for (const o of rows) { const k = o.due_date || ""; if (!g.length || g[g.length - 1][0] !== k) g.push([k, []]); g[g.length - 1][1].push(o); } return g; }
// Each day's bar gets the next of five soft colours (today's is always the green one), so a new day is easy to spot
// while scrolling fast.
const dayTint = (day, i) => "c" + (day === home.today ? 0 : 1 + i % 4);
function orderTable(rows, withDay = true, grouped = false) {
  const tints = {}; let n = 0;
  if (grouped) for (const [day] of byDay(rows)) tints[day] = dayTint(day, day === home.today ? 0 : n++);
  if (PHONE.matches) return grouped ? el("div", {}, byDay(rows).map(([day, xs]) => [el("h3", { class: "dayh " + tints[day] }, dayHead(day, xs.length)), orderList(xs, false)])) : orderList(rows, withDay);
  const head = (day, n_) => el("tr", { class: "dayh " + tints[day] }, el("td", { colspan: 6 }, dayHead(day, n_)));
  const groups = grouped ? byDay(rows) : [["", rows]];
  return el("div", { class: "wrap" }, el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, ["Due", "Order", "For", "Arrangement", "Status", "Total"].map((h, i) => el("th", { class: i === 5 ? "num" : "" }, h)))),
    el("tbody", {}, groups.map(([day, xs]) => [grouped && head(day, xs.length), xs.map(o => el("tr", { tabindex: 0, onclick: () => openOrder(o.id) },
      el("td", {}, withDay && !grouped ? dayLabel(o.due_date) : "", el("small", {}, o.due_window || "")),
      el("td", {}, el("div", { class: "tags" }, chTag(o), o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup")), el("small", {}, ordNo(o.order))),
      el("td", {}, who(o) || "—", el("small", {}, [o.city, o.zip].filter(Boolean).join(" "))),
      el("td", {}, o.arrangement || "—", el("small", {}, [o.card && "card message", o.media ? o.media + " file" + (o.media > 1 ? "s" : "") : ""].filter(Boolean).join(" · "))),
      el("td", {}, stPill(o), (o.problem || o.issue) && el("small", {}, o.problem === "delayed" ? "running late" : "could not deliver")),
      el("td", { class: "num" }, money(o.total))))]))));
}
// ---- Orders = what is still to come (owner 2026-11-30): today's delivery day, then tomorrow's and on. Nothing older:
// past orders live in "All orders" (in More on phones), which is also where the search box at the top looks.
const U = { channel: "", fulfil: "", all: [], total: 0, loading: false, sig: "" };
async function loadUpcoming(more) {
  U.loading = true; if (route.view === "orders" && (!U.all.length || more)) views.orders.update();      // the once-a-minute look redraws nothing unless something changed
  try {
    const r = await call("dash_orders", { p_q: { by: "due", sort: "upcoming", from: home.today, to: "", channel: U.channel, fulfil: U.fulfil, limit: 120, offset: more ? U.all.length : 0 } });
    U.all = more ? U.all.concat(r.rows) : r.rows; U.total = r.total;
  } catch (e) { toast(e.message, true); }
  U.loading = false;
  const sig = JSON.stringify(U.all.map(o => [o.id, o.status, o.problem, o.due_date, o.due_window, o.total]));
  if (route.view === "orders" && (sig !== U.sig || more)) { U.sig = sig; views.orders.update(); } else U.sig = sig;
}
setInterval(() => { if (home && route.view === "orders" && !route.order && !route.customer && !U.loading && document.visibilityState === "visible") loadUpcoming(); }, 60000);      // new orders show up by themselves
views.orders = { title: "Orders", mount(box) {
  this.out = el("div", { class: "view", style: "padding:0" });
  const re = () => { U.sig = ""; loadUpcoming(); };
  box.append(el("div", { class: "headline" }, el("h1", {}, "Orders"), el("small", { class: "sub" }, "Today and what is coming up, by delivery day")),
    el("div", { class: "ofilters open" },
      select([["", "Every channel"], ...Object.entries(CH)], U.channel, v => { U.channel = v; re(); }, "Channel"),
      select([["", "Delivery + pickup"], ["delivery", "Delivery"], ["pickup", "Pickup"]], U.fulfil, v => { U.fulfil = v; re(); }, "Type"),
      B("Earlier orders", () => go("allorders"), "q", { title: "Every order, past ones too, with search and dates." })), this.out);
  U.sig = ""; this.update(); loadUpcoming();
}, update() {
  if (!this.out) return;
  const rows = U.all.filter(o => o.status !== "cancelled");      // a cancelled order is not "to come"
  this.out.replaceChildren(el("div", { class: "sub" }, U.loading && !U.all.length ? "Loading…" : `${rows.length} order${rows.length === 1 ? "" : "s"} from today on`),
    rows.length ? orderTable(rows, true, true) : !U.loading && el("div", { class: "card empty" }, "Nothing for today or the coming days with these filters."),
    U.all.length < U.total && el("div", { class: "row" }, B(U.loading ? "Loading…" : "Show more", () => loadUpcoming(true), "q")));
} };
views.allorders = { title: "All orders", icon: "orders", mount(box) {
  const re = () => loadOrders(), q = el("input", { class: "in grow", type: "search", value: O.q, placeholder: "Name, phone, order number, address, card message…", "aria-label": "Search", oninput: e => { O.q = e.target.value.trim(); clearTimeout(this.t); this.t = setTimeout(re, 350); } });
  this.dates = el("span", { class: "row" });
  this.out = el("div", { class: "view", style: "padding:0" });
  const more = el("div", { class: "ofilters" });
  // phones: the search box at the top of the screen is the search; this one and the menus fold away behind "Filters"
  box.append(el("div", { class: "headline" }, el("h1", {}, "All orders"), el("button", { class: "chip fbtn", type: "button", "aria-pressed": "false", onclick: e => { e.currentTarget.setAttribute("aria-pressed", String(more.classList.toggle("open"))); } }, "Filters")),
    el("div", { class: "row obar" }, q), more, this.out);
  more.append(
    select([["", "Every channel"], ...Object.entries(CH)], O.channel, v => { O.channel = v; re(); }, "Channel"),
    select([["", "Any status"], ["open", "Open"], ["problem", "Has a problem"], ...Object.entries(ST)], O.status, v => { O.status = v; re(); }, "Status"),
    select([["", "Delivery + pickup"], ["delivery", "Delivery"], ["pickup", "Pickup"]], O.fulfil, v => { O.fulfil = v; re(); }, "Type"),
    select([["today", "Today"], ["next", "Coming up"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["all", "All time"], ["custom", "Pick dates"]], O.range, v => { O.range = v; this.datesUi(); re(); }, "Dates"),
    select([["due", "by delivery day"], ["placed", "by order day"]], O.by, v => { O.by = v; re(); }, "Date kind"), this.dates,
    isOwner() && B("Save as spreadsheet", () => exportCsv().catch(e => toast(e.message, true)), "q"));
  this.datesUi(); loadOrders();
}, datesUi() {
  const d = k => el("input", { class: "in", type: "date", value: O[k], "aria-label": k === "from" ? "From" : "To", onchange: e => { O[k] = e.target.value; loadOrders(); } });
  this.dates.replaceChildren(...(O.range === "custom" ? [d("from"), "to", d("to")] : []));
}, update() {
  if (!this.out) return;
  this.out.replaceChildren(el("div", { class: "sub" }, O.loading && !O.rows.length ? "Searching…" : `${O.total} order${O.total === 1 ? "" : "s"}` + (isOwner() ? ` · ${money(O.sum)} (cancelled left out)` : "")),
    O.rows.length ? orderTable(O.rows, true, O.by === "due") : !O.loading && el("div", { class: "card empty" }, "No orders match. Try a wider date range or fewer filters."),
    O.rows.length < O.total && el("div", { class: "row" }, B(O.loading ? "Loading…" : "Show more", () => loadOrders(true), "q")));
} };

// ------------------------------------------------------------------------------------------ New order (pickup + carry-out)
// Type the order here; the shop PC turns it into a Shopify draft order and hands back a secure pay link. The card is
// typed on Shopify's own page (never in this app), or the order is marked paid by cash / other. Once paid it is a normal
// Shopify order and shows on the board within a minute (pickup = listed as a phone order, carry-out = as a walk-in).
// The store's arrangements (name, sizes, prices, small picture), copied to the database by the shop PC. Typing three
// letters of an item suggests them; small spelling slips are forgiven (one wrong, missing or swapped letter in a
// short word, two in a long one). A few everyday words without a price stay as a fallback.
const ITEM_HINTS = ["Florist Choice", "Dozen roses", "Wrapped bouquet", "Vase arrangement", "Vase", "Plant", "Balloon", "Chocolates", "Sympathy arrangement"];
const CAT = { items: [], got: 0 };
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ'’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
function catSet(list) {
  const seen = new Set(), all = (list || []).map(p => { const prices = (p.v || []).map(v => +v[1]).filter(isFinite); seen.add(norm(p.t));
    return { t: p.t, h: p.h || "", i: p.i || "", o: p.o || [], v: p.v || [], w: norm(p.t).split(" "), from: prices.length ? Math.min(...prices) : 0, to: prices.length ? Math.max(...prices) : 0 }; });
  CAT.items = all.concat(ITEM_HINTS.filter(h => !seen.has(norm(h))).map(h => ({ t: h, i: "", v: [], w: norm(h).split(" "), from: 0, to: 0, plain: true })));
}
async function catLoad() {
  if (!CAT.items.length) { let kept = []; try { kept = JSON.parse(localStorage.getItem("loop_catalog") || "[]"); } catch (e) { /* no saved copy */ } catSet(kept); }
  if (Date.now() - CAT.got < 600000) return;
  CAT.got = Date.now();
  try { const c = await rpc("dash_catalog", {}); if (c && c.items && c.items.length) { catSet(c.items); try { localStorage.setItem("loop_catalog", JSON.stringify(c.items)); } catch (e) { /* fine without */ } } } catch (e) { CAT.got = 0; }
}
const bigPic = (src, w) => String(src || "").replace(/width=\d+/, "width=" + w);      // the same store picture, larger
// An arrangement's choices the way the website shows them: one row per option (Size, then Presentation). Null when the
// store's size names do not split cleanly into those options; the screen then falls back to one chip per size.
function catGroups(p) {
  const o = p.o || [];
  if (!o.length || p.v.length < 2) return null;
  const parts = p.v.map(v => String(v[0]).split(" / "));
  return parts.some(x => x.length !== o.length) ? null : o.map((name, k) => ({ name, values: [...new Set(parts.map(x => x[k]))] }));
}
function near(a, b) {         // how many letters are wrong, missing, extra or swapped between two short words
  const m = a.length, n = b.length;
  let p2 = null, p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const c = [i];
    for (let j = 1; j <= n; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (p2 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c[j] = v;
    }
    p2 = p; p = c;
  }
  return p[n];
}
function wordFit(q, w) {      // how well a typed word fits one word of a name; 0 = not at all
  if (w === q) return 4;
  if (w.startsWith(q)) return 3;
  if (q.length >= 3 && w.includes(q)) return 2;
  const slack = q.length <= 3 ? 0 : q.length <= 6 ? 1 : 2;
  if (!slack || w[0] !== q[0] && q.length < 6) return 0;
  let best = 9;
  for (const L of [q.length - 1, q.length, q.length + 1]) if (L > 1 && L <= w.length) best = Math.min(best, near(q, w.slice(0, L)));
  return best <= slack ? 1.6 - best * 0.4 : 0;
}
function catFind(text) {
  const qs = norm(text).split(" ").filter(Boolean);
  if (qs.join("").length < 3) return [];
  const out = [];
  for (const p of CAT.items) {
    let total = 0;
    for (const q of qs) { let best = 0; p.w.forEach((w, k) => { const s = wordFit(q, w) - k * 0.01; if (s > best) best = s; }); if (best <= 0) { total = -1; break; } total += best; }
    if (total > 0) out.push([total - p.w.length * 0.02 - (p.plain ? 100 : 0), p]);         // the store's own arrangements always come before the plain words
  }
  return out.sort((x, y) => y[0] - x[0] || x[1].t.localeCompare(y[1].t)).slice(0, 7).map(x => x[1]);
}
const blankOrder = () => ({ kind: "pickup", first_name: "", last_name: "", phone: "", email: "", zip: "", text_ok: false, date: shopToday(), time: "", items: [{ name: "", price: "", qty: 1 }], card: "", notes: "", discount: "",
  to_name: "", to_phone: "", to_addr: "", to_apt: "", to_city: "", to_state: "MD", to_zip: "", fee: "", instr: "" });
const N_KIND = { pickup: "Pickup", delivery: "Delivery", carryout: "Carry-out" };
const N_TIMES = { pickup: ["", "9:00 AM", "10:00 AM", "11:00 AM", "12:00 PM", "1:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "5:00 PM", "6:00 PM"], delivery: ["", "Morning", "Afternoon", "Before 12 PM", "Before 3 PM", "After 3 PM"] };
const N = { f: null, cur: null, list: [], t: 0, since: 0 };
const shopToday = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);       // the shop's day, near enough for a default
const num = v => { const n = parseFloat(String(v).replace(/[^0-9.]/g, "")); return isFinite(n) ? n : 0; };
const nTotals = f => { const items = f.items.reduce((a, i) => a + num(i.price) * Math.max(1, parseInt(i.qty) || 1), 0), off = Math.min(items, num(f.discount)), tax = Math.round((items - off) * 6) / 100,
  fee = f.kind === "delivery" ? num(f.fee) : 0; return { items, off, tax, fee, total: items - off + tax + fee }; };      // the delivery fee is not taxed, as on the website
const usPhone = v => { const d = String(v || "").replace(/\D/g, ""); return d.length === 10 ? "+1" + d : d.length === 11 && d[0] === "1" ? "+" + d : ""; };
const N_STATE = { wanted: "Sending to Shopify…", working: "Sending to Shopify…", drafted: "Waiting for payment", paid: "Paid", cancelled: "Cancelled", failed: "Did not go through" };
async function nDo(action, arg) {
  try { N.cur = await call("dash_order_new_do", { p_id: N.cur.id, p_action: action, p_arg: arg || {} }); nWatch(); views.neworder.paint(); return true; } catch (e) { toast(e.message, true); return false; }
}
function nWatch() {         // while an order is on its way to Shopify or waiting to be paid: ask again every 2.5 s
  clearInterval(N.t);
  N.t = setInterval(async () => {
    if (route.view !== "neworder" || !N.cur || !["wanted", "working", "drafted"].includes(N.cur.state)) return clearInterval(N.t);
    try { const a = await rpc("dash_order_new_list", { p_id: N.cur.id }); if (a && N.cur && a.id === N.cur.id && JSON.stringify(a) !== JSON.stringify(N.cur)) {
      const was = N.cur.state; N.cur = a; views.neworder.paint(); if (a.state === "paid" && was !== "paid") { toast("Paid. Order " + (a.shop.order || "") + " is in."); nList(); } } } catch (e) { /* next round */ }
  }, 2500);
}
async function nList() { try { N.list = await call("dash_order_new_list", {}); if (route.view === "neworder") views.neworder.paintList(); } catch (e) { /* the list is a convenience */ } }
async function nSave() {
  const f = N.f, phone = usPhone(f.phone), t = nTotals(f), del = f.kind === "delivery", toPhone = usPhone(f.to_phone);
  const where = !del ? "" : !f.to_name.trim() ? "Add who the flowers are for." : f.to_phone.trim() && !toPhone ? "The recipient's phone needs 10 digits." :
    f.to_addr.trim().length < 4 ? "Add the street address." : !f.to_city.trim() ? "Add the city." : !/^[A-Za-z]{2}$/.test(f.to_state.trim()) ? "The state needs two letters, like MD." :
    !/^\d{5}$/.test(f.to_zip.trim()) ? "The delivery ZIP needs 5 digits." : !f.date ? "Pick the delivery day." : !/^\d{1,3}(\.\d{1,2})?$/.test(String(f.fee).trim()) ? "Add the delivery fee (0 if there is none)." : "";
  const bad = !f.first_name.trim() ? "Add the customer's first name." : f.phone.trim() && !phone ? "The mobile number needs 10 digits." : f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim()) ? "That email does not look right." :
    (f.zip || "").trim() && !/^\d{5}$/.test(f.zip.trim()) ? "The billing ZIP needs 5 digits." : where ? where : f.kind === "pickup" && !f.date ? "Pick the pickup day." : f.items.some(i => !i.name.trim() || num(i.price) <= 0) ? "Each item needs a name and a price." : t.total <= 0 ? "The total is $0." : "";
  if (bad) return toast(bad, true);
  const form = { kind: f.kind, first_name: f.first_name.trim(), last_name: f.last_name.trim(), phone, email: f.email.trim(), zip: (f.zip || "").trim(), text_ok: !!(phone && f.text_ok),
    date: f.kind !== "carryout" ? f.date : "", time: f.kind !== "carryout" ? f.time : "", card: f.card.trim(), notes: f.notes.trim(), discount: num(f.discount) ? num(f.discount).toFixed(2) : "",
    ...(del ? { to_name: f.to_name.trim(), to_phone: toPhone, to_addr: f.to_addr.trim(), to_apt: f.to_apt.trim(), to_city: f.to_city.trim(), to_state: f.to_state.trim().toUpperCase(),
      to_zip: f.to_zip.trim(), fee: num(f.fee).toFixed(2), instr: f.instr.trim() } : {}),
    items: f.items.map(i => ({ name: i.name.trim(), price: num(i.price).toFixed(2), qty: Math.max(1, parseInt(i.qty) || 1) })) };
  try { N.cur = await call("dash_order_new", { p_form: form }); N.since = Date.now(); N.f = blankOrder(); nWatch(); views.neworder.paint(); scrollTo(0, 0); nList(); } catch (e) { toast(e.message, true); }
}
function nPaidHow() {
  const m = modal("How was it paid?", el("p", { class: "sub", style: "margin:0" }, "This marks the order as paid in Shopify without a card. Use it only when you have the money."),
    el("div", { class: "acts" }, [["cash", "Cash"], ["card reader", "Card reader"], ["zelle", "Zelle"], ["other", "Other"]].map(([v, t]) => B(t, async () => { m.remove(); await nDo("paid", { how: v }); }, "p")), B("Go back", () => m.remove(), "q")));
}
views.neworder = { title: "New order", mount(box) {
  if (!N.f) N.f = blankOrder();
  this.main = el("div"); this.listBox = el("div");
  box.append(el("h1", {}, "New order"), el("p", { class: "sub" }, "Delivery, pickup and carry-out. The card is typed on Shopify's secure page."), this.main, this.listBox);
  this.paint(); nList(); catLoad(); if (N.cur) nWatch();
}, update() { /* typing must not be disturbed: this screen repaints itself only when its own order changes */ },
paintList() {
  const rows = N.list.filter(a => !N.cur || a.id !== N.cur.id).slice(0, 8);
  this.listBox.replaceChildren(rows.length ? el("div", { class: "card", style: "margin-top:14px" }, el("div", { class: "row nrec" }, el("h2", { class: "grow" }, "Recents"),
      // Clear: finished orders leave this list (nothing is deleted; they stay under Orders). One still waiting for payment stays.
      B("Clear", async () => { if (!await ask("Clear the Recents list?\n\nFinished orders leave this list; they stay under Orders. An order still waiting for payment stays here.", "Clear")) return;
        try { const r = await call("dash_order_new_clear", {}); toast(r.cleared ? "Recents cleared." : "Nothing to clear: these are still waiting for payment."); nList(); } catch (e) { toast(e.message, true); } }, "s q")),
      el("div", { class: "olist" }, rows.map(a =>
    prow("nrow", () => { N.cur = a; nWatch(); this.paint(); scrollTo(0, 0); }, [a.form.first_name, a.form.last_name].filter(Boolean).join(" "), a.shop.total ? money(a.shop.total) : "",
      (a.form.kind === "carryout" ? "Carry-out" : N_KIND[a.form.kind] + " " + (a.form.date ? fmtDate(a.form.date) : "")) + " · " + a.form.items.map(i => i.name).join(", "), "", N_STATE[a.state] + (a.shop.order ? " · " + a.shop.order : ""))))) : "");
},
paint() { if (N.cur) this.done(); else this.form(); this.paintList(); },
form() {
  const f = N.f, textRow = el("label", { class: "row check" }), rows = el("div", { class: "nitems" }), when = el("div", { class: "nsec" });
  const lab = t => el("b", { class: "nlab" }, t);
  const inp = (key, ph, more = {}) => el("input", { class: "in", value: f[key], placeholder: ph, "aria-label": ph, oninput: e => { f[key] = e.target.value; side(); }, ...more });
  const vItems = el("b", {}), vTax = el("b", {}), vTotal = el("b", {});
  // The delivery fee fills itself in: once the address is complete the shop PC measures how far it is from the shop
  // (straight line, like the website's delivery zones) and answers with the owner's price for that distance
  // (loop/app_orders.py FEES). A fee typed by hand is never overwritten.
  const feeInput = el("input", { value: f.fee, inputmode: "decimal", maxlength: 6, placeholder: "0", "aria-label": "Delivery fee in dollars", oninput: e => { f.fee = e.target.value; f.feeTyped = !!e.target.value.trim(); feeSay(); totals(); } });
  const feeRow = el("label", { class: "row" }, el("span", { class: "grow" }, "Delivery fee"), el("span", { class: "nbox" }, el("span", {}, "$"), feeInput));
  const feeNote = el("small", { class: "sub nfee", role: "status" });
  let feeT = 0;
  const feeSay = text => { const a = f.feeInfo; feeNote.textContent = text != null ? text : !a ? "" : !a.fee ? a.note || "Type the delivery fee."
    : a.miles + " miles from the shop" + (a.approx ? " (measured to the middle of that ZIP: the street was not found)" : "") + ": delivery " + money(a.fee)
      + (f.feeTyped && num(f.fee) !== num(a.fee) ? ". You typed your own fee." : ".") + (f.addrHint || ""); };
  const feeAsk = () => {
    clearTimeout(feeT);
    if (f.kind !== "delivery") return;
    const a = { street: f.to_addr.trim(), city: f.to_city.trim(), state: f.to_state.trim().toUpperCase(), zip: f.to_zip.trim() }, key = JSON.stringify(a);
    if (a.street.length < 4 || !a.city || !/^[A-Z]{2}$/.test(a.state) || !/^\d{5}$/.test(a.zip) || key === f.feeKey) return;
    feeT = setTimeout(async () => {
      f.feeKey = key; f.feeInfo = null; feeSay("Working out the delivery fee…");
      try {
        const id = await rpc("dash_fee_ask", { p_addr: a });
        let ans = null;
        for (let k = 0; k < 18 && !ans; k++) { await new Promise(r => setTimeout(r, 700)); if (f.feeKey !== key) return; ans = await rpc("dash_fee_get", { p_id: id }); }
        if (f.feeKey !== key) return;
        if (!ans) { f.feeKey = ""; return feeSay("The shop PC did not answer. Type the delivery fee."); }
        f.feeInfo = ans;
        if (ans.fee && !f.feeTyped) { f.fee = String(+ans.fee); feeInput.value = f.fee; }
        feeSay(); totals();
      } catch (e) { f.feeKey = ""; feeSay("The fee could not be worked out. Type it."); }
    }, 900);
  };
  const sum = el("div", { class: "nsum" },
    el("div", { class: "row" }, el("span", { class: "grow" }, "Items"), vItems),
    el("label", { class: "row" }, el("span", { class: "grow" }, "Discount"), el("span", { class: "nbox" }, el("span", {}, "−$"),
      el("input", { value: f.discount, inputmode: "decimal", maxlength: 8, placeholder: "0", "aria-label": "Discount in dollars", oninput: e => { f.discount = e.target.value; totals(); } }))),
    feeRow, el("div", { class: "row" }, el("span", { class: "grow" }, "Tax (about 6%)"), vTax),
    el("div", { class: "row tot" }, el("span", { class: "grow" }, "Total"), vTotal));
  // The picture of the arrangement being sold. Wide screens: a panel beside the form (the item last touched, small
  // pictures of the others under it). Phones: the panel is hidden and each item carries a small picture, tap = larger.
  const showBox = el("aside", { class: "card nshow", hidden: true, "aria-label": "Picture of the arrangement" });
  let active = 0, shown = "";
  const show = () => {
    const pics = f.items.filter(x => x.p && x.p.i), it = pics.includes(f.items[active]) ? f.items[active] : pics[0];
    const sig = it ? JSON.stringify([it.p.t, it.size, it.price, pics.map(x => x.p.t)]) : "";
    if (sig === shown) return;
    shown = sig; showBox.hidden = !it;
    showBox.replaceChildren(...(it ? [el("img", { src: bigPic(it.p.i, 900), alt: it.p.t }), el("b", {}, it.p.t),
      el("span", { class: "sub" }, [it.size, num(it.price) ? money(num(it.price)) : ""].filter(Boolean).join(" · ")),
      it.p.h ? el("a", { href: "https://bloomingtreasure.com/products/" + it.p.h, target: "_blank", rel: "noopener" }, "Open it on the website") : "",
      pics.length > 1 ? el("div", { class: "nthumbs" }, pics.map(x => el("button", { type: "button", class: x === it ? "on" : "", "aria-label": x.p.t, onclick: () => { active = f.items.indexOf(x); show(); } }, el("img", { src: x.p.i, alt: "" })))) : ""] : []));
  };
  const totals = () => { const t = nTotals(f); vItems.textContent = money(t.items); vTax.textContent = money(t.tax); vTotal.textContent = money(t.total); show(); };
  // Address search (Google, asked by the database itself: loop/sql/031 dash_addr_suggest / dash_addr_pick, so one
  // round trip and the key never reaches a page). Typing the street lists full addresses; picking one fills street,
  // city, state and ZIP and, because Google says where it is, the delivery fee. With no Google key in the database
  // the first answer says "off" and the form stays as plain boxes.
  const addrList = el("div", { class: "sugg", role: "listbox", "aria-label": "Addresses" });
  addrList.hidden = true;
  let street = null, addrT = 0, addrSeq = 0;
  const addrKey = () => JSON.stringify({ street: f.to_addr.trim(), city: f.to_city.trim(), state: f.to_state.trim().toUpperCase(), zip: f.to_zip.trim() });
  const addrSess = () => f.addrSess || (f.addrSess = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(16).slice(2)).slice(0, 36));
  const addrPick = async p => {
    const my = ++addrSeq; addrList.hidden = true; f.to_addr = p.main; f.addrPicked = p.main; if (street) street.value = p.main; feeSay("Filling in the address…");
    try {
      const a = await rpc("dash_addr_pick", { p_place: p.id, p_session: addrSess() }); f.addrSess = "";
      if (my !== addrSeq) return;
      if (!a || a.off || a.error || !(a.street || a.name || a.city)) return feeSay("");
      // Some places (a campus, a park) have no street number at Google: the place's name then stands on the street
      // line, the rest still fills in, and a note asks for the building or street.
      const line = a.street || a.name || p.main;
      Object.assign(f, { to_addr: line, addrPicked: line, to_city: a.city || f.to_city, to_state: a.state || f.to_state, to_zip: a.zip || f.to_zip,
        addrHint: a.street ? "" : " Google has no street number for this place: add the building or street if you know it." + (a.zip ? "" : " The ZIP is missing too.") });
      if (a.street && a.name && !f.instr.includes(a.name)) f.instr = a.name + (f.instr.trim() ? ". " + f.instr.trim() : "");      // a hospital or funeral home: its name helps the driver
      if (a.miles != null) { f.feeInfo = { miles: a.miles, fee: a.fee, note: a.note || "", approx: false }; f.feeKey = addrKey(); if (a.fee && !f.feeTyped) { f.fee = String(+a.fee); feeInput.value = f.fee; } }
      drawWhen(); totals();
    } catch (e) { feeSay(""); }
  };
  const addrSearch = () => {
    clearTimeout(addrT);
    const q = f.to_addr.trim();
    if (q !== f.addrPicked && f.addrHint) { f.addrHint = ""; feeSay(); }
    if (N.addrOff || q.length < 4 || q === f.addrPicked) { addrList.hidden = true; return; }
    addrT = setTimeout(async () => {
      const my = ++addrSeq;
      try {
        const a = await rpc("dash_addr_suggest", { p_q: q, p_session: addrSess() });
        if (!a || my !== addrSeq) return;
        if (a.off) { N.addrOff = true; return; }
        if (!(a.list || []).length || document.activeElement !== street) { addrList.hidden = true; return; }
        addrList.replaceChildren(...a.list.map(p => el("button", { type: "button", class: "sopt", role: "option", onpointerdown: e => e.preventDefault(), onclick: () => addrPick(p) },
          el("span", { class: "grow" }, el("span", { class: "amain" }, p.main), el("small", { class: "sub" }, p.rest)))), el("small", { class: "sub gattr" }, "powered by Google"));
        addrList.hidden = false;
      } catch (e) { /* the address can always be typed by hand */ }
    }, 200);
  };
  const side = () => { textRow.hidden = !usPhone(f.phone); totals(); feeAsk(); };
  const itemRow = (it, i) => {
    const list = el("div", { class: "sugg", role: "listbox", "aria-label": "Arrangements from the store" }), sizes = el("div", { class: "nvars" });
    let found = [], at = -1;
    const price = el("input", { value: it.price, inputmode: "decimal", placeholder: "0", "aria-label": "Price of item " + (i + 1), maxlength: 8, oninput: e => { it.price = e.target.value; totals(); } });
    const qty = el("input", { value: it.qty, inputmode: "numeric", "aria-label": "How many", maxlength: 2, oninput: e => { it.qty = e.target.value; totals(); } });
    const step = d => { it.qty = Math.min(99, Math.max(1, (parseInt(it.qty) || 1) + d)); qty.value = it.qty; totals(); };
    const close = () => { list.hidden = true; at = -1; name.setAttribute("aria-expanded", "false"); };
    const mark = () => [...list.children].forEach((b, k) => { b.classList.toggle("at", k === at); if (k === at) b.scrollIntoView({ block: "nearest" }); });
    const pic = el("button", { type: "button", class: "npic", "aria-label": "See the picture larger", onclick: () => { const p = it.p; if (!p || !p.i) return;
      const m = modal(p.t, el("img", { class: "npicbig", src: bigPic(p.i, 900), alt: p.t }), el("div", { class: "acts" }, B("Close", () => m.remove(), "q"))); } });
    const drawPic = () => { const src = it.p && it.p.i; pic.hidden = !src; pic.replaceChildren(src ? el("img", { src, alt: "" }) : ""); };
    const choose = v => { it.size = v[0]; it.name = (it.p.t + " - " + v[0]).slice(0, 120); name.value = it.name; it.price = String(+v[1]); price.value = it.price; drawSizes(); totals(); };
    const chip = (v, text, on) => el("button", { type: "button", class: "nvar" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => choose(v) }, el("span", {}, text), el("b", {}, money(v[1])));
    const drawSizes = () => {         // the website's look: "SIZE — STANDARD" over one row of equal buttons, then the next option
      const p = it.p, many = !!p && p.v.length > 1, g = many ? catGroups(p) : null;
      sizes.hidden = !many;
      if (!many) return sizes.replaceChildren();
      if (!g) return sizes.replaceChildren(el("div", { class: "nchips" }, p.v.map(v => chip(v, v[0], it.size === v[0]))));
      const cur = (p.v.find(v => v[0] === it.size) || p.v[0])[0].split(" / ");
      sizes.replaceChildren(...g.map((grp, k) => el("div", { class: "nopt" }, el("span", { class: "nlab" }, grp.name, it.size ? el("b", {}, " — " + cur[k]) : ""),
        el("div", { class: "nseg", role: "group", "aria-label": grp.name }, grp.values.map(val => {
          const want = cur.map((c, j) => j === k ? val : c).join(" / ");         // this choice, the other rows left as they are
          return chip(p.v.find(x => x[0] === want) || p.v.find(x => x[0].split(" / ")[k] === val), val, !!it.size && cur[k] === val); })))));
    };
    const pick = p => { close(); active = i; it.p = p.plain ? null : p; it.size = ""; it.name = p.t; name.value = p.t; drawPic();
      if (p.v.length > 1) return choose(p.v[0]);         // like the website: the first size is chosen to start with
      if (p.v.length === 1) { it.price = String(+p.v[0][1]); price.value = it.price; } drawSizes(); totals(); };
    const open = () => { found = catFind(it.name); at = -1; if (!found.length || found.length === 1 && found[0].t === it.name.trim()) return close();
      list.replaceChildren(...found.map(p => el("button", { type: "button", class: "sopt", role: "option", onpointerdown: e => e.preventDefault(), onclick: () => pick(p) },
        p.i ? el("img", { src: p.i, alt: "", width: 40, height: 40, loading: "lazy" }) : el("span", { class: "noimg" }), el("span", { class: "grow" }, p.t), p.v.length ? el("b", {}, (p.v.length > 1 && p.from !== p.to ? "from " : "") + money(p.from)) : "")));
      list.hidden = false; name.setAttribute("aria-expanded", "true"); };
    const name = el("input", { class: "in", value: it.name, placeholder: "Item: type 3 letters of an arrangement", "aria-label": "Item " + (i + 1), maxlength: 120, autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-autocomplete": "list",
      onfocus: () => { if (active !== i) { active = i; show(); } },
      oninput: e => { it.name = e.target.value; if (it.p && !norm(it.name).startsWith(norm(it.p.t))) { it.p = null; it.size = ""; drawSizes(); drawPic(); show(); } open(); },
      onkeydown: e => { if (list.hidden) return; if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length; mark(); }
        else if (e.key === "Enter" && at >= 0) { e.preventDefault(); pick(found[at]); } else if (e.key === "Escape") { e.stopPropagation(); close(); } },
      onblur: () => setTimeout(close, 160) });
    list.hidden = true; drawSizes(); drawPic();
    return el("div", { class: "nitem" + (f.items.length > 1 ? " multi" : "") }, el("div", { class: "nname" }, pic, name, list),
      el("div", { class: "nqty" }, el("button", { type: "button", "aria-label": "One less", onclick: () => step(-1) }, "−"), qty, el("button", { type: "button", "aria-label": "One more", onclick: () => step(1) }, "+")),
      el("label", { class: "nbox" }, el("span", {}, "$"), price),
      f.items.length > 1 ? el("button", { class: "btn s q", type: "button", "aria-label": "Remove this item", onclick: () => { f.items.splice(i, 1); drawItems(); totals(); } }, icon("close", 14)) : null, sizes);
  };
  const drawItems = () => rows.replaceChildren(...f.items.map(itemRow));
  const drawWhen = () => {
    const d = f.kind === "delivery", what = d ? "Delivery" : "Pickup";
    when.hidden = f.kind === "carryout"; feeRow.hidden = !d;
    if (when.hidden) return when.replaceChildren();
    const day = el("div", { class: "ngrid" },
      el("input", { class: "in", type: "date", value: f.date, min: shopToday(), "aria-label": what + " day", oninput: e => { f.date = e.target.value; } }),
      el("select", { class: "in", "aria-label": what + " time", onchange: e => { f.time = e.target.value; } }, N_TIMES[f.kind].map(t => el("option", { value: t, selected: t === f.time }, t || "Any time"))));
    if (d) { street = inp("to_addr", "Street address", { maxlength: 100, autocomplete: "off", onblur: () => setTimeout(() => { addrList.hidden = true; }, 180) }); street.addEventListener("input", addrSearch); }
    when.replaceChildren(...(d ? [lab("Deliver to"), el("div", { class: "ngrid" },
      inp("to_name", "Recipient name", { maxlength: 60, autocomplete: "off" }), inp("to_phone", "Their phone", { inputmode: "tel", maxlength: 20, autocomplete: "off" }),
      el("div", { class: "nname wide" }, street, addrList),
      inp("to_apt", "Apt / room", { maxlength: 40, autocomplete: "off" }), inp("to_city", "City", { maxlength: 40, autocomplete: "off" }),
      inp("to_state", "State", { maxlength: 2, autocomplete: "off", autocapitalize: "characters" }), inp("to_zip", "ZIP", { inputmode: "numeric", maxlength: 5, autocomplete: "off" })),
      feeNote,
      el("textarea", { class: "in", placeholder: "Delivery instructions (optional)", "aria-label": "Delivery instructions", maxlength: 400, style: "min-height:44px", oninput: e => { f.instr = e.target.value; } }, f.instr),
      lab("Delivery day"), day] : [lab("Pickup"), day]));
    if (d) { feeSay(); feeAsk(); }
  };
  const kind = el("div", { class: "nkind", role: "tablist" }, ["pickup", "delivery", "carryout"].map(v =>
    el("button", { type: "button", role: "tab", "aria-selected": String(f.kind === v), onclick: e => { if (f.kind !== v) f.time = ""; f.kind = v; for (const b of kind.children) b.setAttribute("aria-selected", String(b === e.currentTarget)); drawWhen(); totals(); } }, N_KIND[v])));
  textRow.append(el("input", { type: "checkbox", checked: f.text_ok, onchange: e => { f.text_ok = e.target.checked; } }), "They said yes to texts about this order (ask first)");
  this.main.replaceChildren(el("div", { class: "nwrap" }, el("div", { class: "card nform" }, kind,
    el("div", { class: "nsec" }, lab("Customer"), el("div", { class: "ngrid" }, inp("first_name", "First name", { maxlength: 40, autocomplete: "off" }), inp("last_name", "Last name", { maxlength: 40, autocomplete: "off" }),
      inp("phone", "Mobile", { inputmode: "tel", maxlength: 20, autocomplete: "off" }), inp("email", "Email (optional)", { inputmode: "email", maxlength: 120, autocomplete: "off", autocapitalize: "none" }),
      inp("zip", "Billing ZIP", { inputmode: "numeric", maxlength: 5, autocomplete: "off" }), el("small", { class: "sub nhint" }, "Optional. Card over the phone? Ask for the ZIP the card is billed to.")), textRow),
    when,
    el("div", { class: "nsec" }, lab("What they are buying"), rows,
      el("div", { class: "row" }, B("+ Add an item", () => { f.items.push({ name: "", price: "", qty: 1 }); drawItems(); rows.lastChild.querySelector("input").focus(); }, "s q"))),
    el("div", { class: "nsec" }, lab("Card message and notes"),
      el("textarea", { class: "in", placeholder: "Card message (optional)", "aria-label": "Card message", maxlength: 600, oninput: e => { f.card = e.target.value; } }, f.card),
      el("textarea", { class: "in", placeholder: "Notes for the shop (optional)", "aria-label": "Notes for the shop", maxlength: 600, style: "min-height:44px", oninput: e => { f.notes = e.target.value; } }, f.notes)),
    sum, el("div", { class: "acts" }, B("Save and take payment", nSave, "p"), B("Clear", () => { N.f = blankOrder(); this.form(); }, "q"))), showBox));
  drawItems(); drawWhen(); side();
},
done() {
  const a = N.cur, f = a.form, s = a.shop || {}, asks = a.asks || {}, who = [f.first_name, f.last_name].filter(Boolean).join(" "), est = nTotals(f), del = f.kind === "delivery";
  const waiting = ["wanted", "working"].includes(a.state), slow = waiting && Date.now() - new Date(a.at) > 25000;
  const line = (k, v, cls) => el("div", { class: "row " + (cls || "") }, el("span", { class: "grow" }, k), el("b", {}, v));
  const again = B("New order", () => { clearInterval(N.t); N.cur = null; this.paint(); nList(); }, a.state === "drafted" || waiting ? "q" : "p");
  this.main.replaceChildren(el("div", { class: "card ndone" },
    el("div", { class: "nhead" }, el("div", { class: "grow" }, el("b", {}, who), el("small", { class: "sub" }, f.kind === "carryout" ? "Carry-out" : N_KIND[f.kind] + (f.date ? " " + fmtDate(f.date) : "") + (f.time ? ", " + f.time : "")),
        del && el("small", { class: "sub" }, "To " + [f.to_name, [f.to_addr, f.to_apt].filter(Boolean).join(" "), f.to_city + " " + f.to_state + " " + f.to_zip].join(", "))),
      el("span", { class: "tag " + (a.state === "paid" ? "" : a.state === "failed" || a.state === "cancelled" ? "b" : "w") }, N_STATE[a.state])),
    el("div", { class: "nlines" }, f.items.map(i => line((i.qty > 1 ? i.qty + " × " : "") + i.name, money(num(i.price) * i.qty))), est.off ? line("Discount", "-" + money(est.off)) : "",
      del ? line("Delivery", money(s.delivery != null ? s.delivery : est.fee)) : "", line("Tax", s.tax != null ? money(s.tax) : "about " + money(est.tax)), line("Total", s.total != null ? money(s.total) : "about " + money(est.total), "tot")),
    waiting && el("p", { class: "sub", style: "margin:0" }, slow ? "This is taking longer than usual. The shop PC makes the Shopify order: is it on?" : "Making the order in Shopify. A few seconds…"),
    a.state === "failed" && el("p", { class: "bad", style: "margin:0" }, s.error || "It could not be made in Shopify."),
    s.error && a.state === "drafted" && el("small", { class: "bad" }, s.error),
    a.state === "drafted" && [
      // skip_shop_pay: without it a browser that is signed in to Shop Pay opens the page with ITS OWN saved card
      // (on the shop PC: the owner's) one click from "Pay now". The texted / emailed link stays plain for customers.
      el("a", { class: "btn p ncard", href: s.pay_url + (s.pay_url.includes("?") ? "&" : "?") + "skip_shop_pay=true", target: "_blank", rel: "noopener" }, "Card"),
      el("small", { class: "sub" }, "Opens Shopify's secure page, already filled in: type the card number, expiry, security code and the name on the card, then Pay now. This screen turns to Paid by itself." + (f.zip && !s.error ? " Billing ZIP " + f.zip + " is already on it." : "") + (asks.text && /^not sent/.test(asks.text) ? " The text could not be sent (" + asks.text.slice(10) + ")." : "")),
      el("div", { class: "nsend" },
        f.phone && f.text_ok && B(asks.text === "sent" ? "Texted ✓" : asks.text === "wanted" ? "Texting…" : "Text pay link", () => nDo("text"), "", { disabled: asks.text === "wanted" }),
        f.email && B(asks.email === "sent" ? "Emailed ✓" : asks.email === "wanted" ? "Emailing…" : "Email pay link", () => nDo("email"), "", { disabled: asks.email === "wanted" }),
        B("Copy pay link", () => copyText(s.pay_url, "Pay link"), "")),
      el("div", { class: "nsend" }, B(asks.paid ? "Marking it paid…" : "Paid by cash / other", nPaidHow, "", { disabled: !!asks.paid && asks.paid !== "not done" }),
        B(asks.cancel === true ? "Cancelling…" : "Cancel order", async () => await ask("Cancel this order? The pay link stops working.", "Cancel the order") && nDo("cancel"), "d", { disabled: asks.cancel === true })),
      el("div", { class: "acts" }, again)],
    a.state === "paid" && [el("p", { class: "npaid" }, icon("check", 22), ` Paid${s.how && s.how !== "card on Shopify" ? " (" + s.how + ")" : ""}. Order ${s.order || ""}`),
      el("small", { class: "sub" }, f.kind === "carryout" ? "It is in Shopify as paid and handed over, and shows under Orders within a minute." : "It is in Shopify and shows on the board within a minute."),
      // The receipt goes out by itself: a text with the amount and the tracking link (loop/send.py), and Shopify's own email.
      el("small", { class: "sub" }, "Receipt: " + (f.kind !== "carryout" && f.phone && f.text_ok ? "sent by text within a few minutes (between 8am and 8pm), with the link to follow the order." + (f.email ? " Shopify also emails one." : "")
        : f.email ? "Shopify emails it to " + f.email + "." : "none goes out. There is no email on this order" + (f.kind === "carryout" ? "." : " and no mobile with a yes to texts."))),
      el("div", { class: "acts" }, again, B("Go to Today", () => go("today"), "q"))],
    (a.state === "cancelled" || a.state === "failed") && el("div", { class: "acts" }, again,
      // Edit: the same order back in the form, to fix what Shopify or the address check refused
      a.state === "failed" && B("Edit", () => { clearInterval(N.t); N.f = { ...blankOrder(), ...f, phone: (f.phone || "").replace(/^\+1/, ""), to_phone: (f.to_phone || "").replace(/^\+1/, ""), items: f.items.map(i => ({ ...i })) }; N.cur = null; this.paint(); }, "q"),
      a.state === "failed" && B("Try again", async () => { try { N.cur = await call("dash_order_new", { p_form: f }); nWatch(); this.paint(); } catch (e) { toast(e.message, true); } }, "q")),
    waiting && el("div", { class: "acts" }, B("Cancel this order", async () => await ask("Cancel this order?", "Cancel the order") && nDo("cancel"), "s d"), again)));
} };

// ------------------------------------------------------------------------------------------ Deliveries + live map
// D.day = "today" | "tomorrow" | a picked day. f = counter / attention filter, sel = ticked rows, hot = the row and pin
// that are selected together, focus = one driver's route alone on the map, pane = queue | draft, tab = phone tab.
const D = { day: "today", plan: { driver: "", ids: null }, f: "", q: "", sort: "urgent", sel: new Set(), mode: "dispatch", tab: "queue", pane: "queue", hot: "", focus: "", drv: true, full: false, fit: 0, rows: [], got: "", sig: "" };
let mapLib, mapStyle;
// The map look (2026-11-27, owner: "more modern"): OpenFreeMap's light "positron" style, re-tinted to the app's
// colours: pale ground, white roads with a fine edge, soft green parks, soft blue water, dark crisp labels.
const MAP_FILL = { background: "#F3F5F4", park: "#DCEFE2", landcover_wood: "#D6EBDC", water: "#CDE2F4", landuse_residential: "#EEF1EF", building: "#E4E9E6", "aeroway-area": "#EEF1EF" };
function tune(style) {
  const drop = /^(landcover_ice|landcover_glacier|boundary_disputed|railway_.*dashline|highway_.*_subtle|highway-shield-non-us)/;
  style.layers = style.layers.filter(l => !drop.test(l.id)).map(l => {
    const p = l.paint = Object.assign({}, l.paint), id = l.id;
    if (id === "background") p["background-color"] = MAP_FILL.background;
    else if (l.type === "fill" && MAP_FILL[id]) p["fill-color"] = MAP_FILL[id];
    else if (id === "waterway") p["line-color"] = MAP_FILL.water;
    else if (l.type === "line" && l["source-layer"] === "transportation")
      p["line-color"] = /rail/.test(id) ? "#D5DCD8" : /_casing$/.test(id) ? "#C6D0CA" : /path/.test(id) ? "#E3E8E5" : "#FFFFFF";
    else if (l.type === "symbol") {
      if (/^label_/.test(id)) { p["text-color"] = "#1F2E27"; p["text-halo-color"] = "rgba(255,255,255,.9)"; p["text-halo-width"] = 1.4; }
      else if (/^highway-name/.test(id)) { p["text-color"] = "#66736C"; p["text-halo-color"] = "rgba(255,255,255,.9)"; p["text-halo-width"] = 1.2; }
      else if (/^water/.test(id)) p["text-color"] = "#4C7CA8";
    }
    return l;
  });
  return style;
}
// Google's own road map (owner 2026-12-01: "use google maps view, the default one not satellite"): Google's Map Tiles
// API, drawn by the same map library, so pins, labels and lines work as before. The map key ("Orders app map": Map
// Tiles only, only from this app's two addresses, capped per day) is not in these public files: a signed-in owner or
// staff page gets it from the database (dash_map). A "session" from Google lasts about two weeks and is kept in this
// browser. This page sends no referrer anywhere; Google's map requests alone carry the site's address (never the
// page's own link), because the key only works from this site. Anything goes wrong = the app's own light map.
let gmap = null;      // { key, session } while Google's map is in use
const G_TILES = "https://tile.googleapis.com/";
const gFetch = (url, opt) => fetch(url, { referrerPolicy: "origin", ...opt });
async function googleMap() {
  try {
    const r = await call("dash_map");
    if (!r || !r.key) return null;
    const tag = r.key.slice(-6);
    let s = null; try { s = JSON.parse(localStorage.getItem("loop_gmap") || "null"); } catch (e) { /* none kept */ }
    if (!s || s.k !== tag || !s.session || !(s.exp > Date.now() / 1000 + 3600)) {
      const j = await gFetch(G_TILES + "v1/createSession?key=" + encodeURIComponent(r.key), { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mapType: "roadmap", language: "en-US", region: "US", scale: "scaleFactor2x", highDpi: true }) }).then(x => x.ok ? x.json() : null);
      if (!j || !j.session) return null;
      s = { k: tag, session: j.session, exp: +j.expiry || Date.now() / 1000 + 86400 };
      try { localStorage.setItem("loop_gmap", JSON.stringify(s)); } catch (e) { /* private window */ }
    }
    return { key: r.key, session: s.session };
  } catch (e) { return null; }
}
const gStyle = g => ({ version: 8, sources: { g: { type: "raster", tiles: [`gmap://v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(g.session)}&key=${encodeURIComponent(g.key)}`], tileSize: 256, maxzoom: 22 } },
  layers: [{ id: "g", type: "raster", source: "g" }] });
const ownStyle = () => fetch("https://tiles.openfreemap.org/styles/positron").then(r => r.json()).then(tune);
function loadMapLib() {
  return mapLib = mapLib || Promise.all([
    new Promise((ok, bad) => { const s = el("script", { src: "vendor/maplibre-gl.js" }); s.onload = ok; s.onerror = bad; document.head.append(el("link", { rel: "stylesheet", href: "vendor/maplibre-gl.css" }), s); })
      .then(() => maplibregl.addProtocol("gmap", async (req, stop) => {      // Google's map squares, fetched with the site's address attached
        const r = await gFetch(G_TILES + req.url.slice(7), { signal: stop.signal });
        if (!r.ok) { if ([400, 401, 403, 429].includes(r.status)) gmapFailed(); throw new Error("Google map square: HTTP " + r.status); }
        return { data: await r.arrayBuffer() };
      })),
    googleMap().then(async g => { gmap = g; mapStyle = g ? gStyle(g) : await ownStyle(); })]);
}
// Google refused a map square (the day's cap is reached, the key or the kept session is no longer good): every map
// on screen goes back to the app's own light map until the page is next opened.
let gmapDown = false;
async function gmapFailed() {
  if (gmapDown) return; gmapDown = true; gmap = null;
  try { localStorage.removeItem("loop_gmap"); } catch (e) { /* nothing kept */ }
  try { mapStyle = await ownStyle(); } catch (e) { return; }
  document.querySelectorAll(".map").forEach(node => { if (!node._map) return; try { node._map.remove(); } catch (e) { /* gone */ } node._map = null; node._fit = null; node.replaceChildren(); if (node._last) drawMap(node, ...node._last); });
}
// Google asks for its name on the map and its own copyright line for the part of the map on screen.
function gCredit(node, m) {
  const text = el("span", {}, "Map data \u00a9 Google");
  node.append(el("div", { class: "gname", "aria-hidden": "true" }, "Google Maps"), el("div", { class: "gcopy" }, text));
  let t; const ask_ = () => { clearTimeout(t); t = setTimeout(async () => {
    if (!gmap || !node.isConnected) return;
    try {
      const b = m.getBounds(), q = new URLSearchParams({ session: gmap.session, key: gmap.key, zoom: String(Math.max(0, Math.min(22, Math.round(m.getZoom()) + 1))),
        north: b.getNorth().toFixed(5), south: b.getSouth().toFixed(5), east: b.getEast().toFixed(5), west: b.getWest().toFixed(5) });
      const j = await gFetch(G_TILES + "tile/v1/viewport?" + q).then(x => x.ok ? x.json() : null);
      if (j && j.copyright) text.textContent = j.copyright;
    } catch (e) { /* the line above stays */ }
  }, 900); };
  m.on("moveend", ask_); ask_();
}
// A map in `node` showing points [{lng, lat, label, cls, color}] and lines: either one trail [[lat, lng], …] or
// several [{pts: [[lat, lng], …], color}], each in its own colour. opt = {pad, maxZoom} for the first fit. Call again to update.
const mapLines = trail => !trail || !trail.length ? [] : Array.isArray(trail[0]) ? [{ pts: trail }] : trail.filter(l => l && l.pts && l.pts.length > 1);
const lineData = lines => ({ type: "FeatureCollection", features: lines.map(l => ({ type: "Feature", properties: { ...(l.color && { color: l.color }), draft: !!l.draft, dim: !!l.dim }, geometry: { type: "LineString", coordinates: l.pts.map(t => [t[1], t[0]]) } })) });
async function drawMap(node, points, trail, opt) {
  node._last = [points, trail, opt];
  try { await loadMapLib(); } catch (e) { node.textContent = "The map could not load."; return; }
  if (!node.isConnected) return;
  let m = node._map;
  if (!m) {
    if (node._making) return;      // a map is being made for this box: its first drawing uses node._last
    node._making = true;
    try {
      const g = !!gmap;
      m = new maplibregl.Map({ container: node, style: mapStyle, center: SHOP, zoom: 10.5, maxZoom: g ? 19 : 17, attributionControl: g ? false : { compact: true }, dragRotate: false, pitchWithRotate: false });
      m._marks = []; await new Promise(ok => m.once("load", ok));
      const round = { "line-cap": "round", "line-join": "round" };
      m.addSource("trail", { type: "geojson", data: lineData([]) });
      // on Google's colourful map the line gets a white edge and a deeper green, so it reads as "the route"
      const faint = full => ["case", ["==", ["get", "dim"], true], .2, full], col = ["coalesce", ["get", "color"], g ? "#0A8F55" : "#12B76A"], isDraft = ["==", ["get", "draft"], true];
      if (g) m.addLayer({ id: "trail-edge", type: "line", source: "trail", paint: { "line-color": "#FFFFFF", "line-width": 8, "line-opacity": faint(.95) }, layout: round });
      // a route that has been sent is a solid line; a draft nobody has sent yet is dashed
      m.addLayer({ id: "trail", type: "line", source: "trail", filter: ["!", isDraft], paint: { "line-color": col, "line-width": g ? 5 : 4, "line-opacity": faint(g ? 1 : .9) }, layout: round });
      m.addLayer({ id: "trail-draft", type: "line", source: "trail", filter: isDraft, paint: { "line-color": col, "line-width": g ? 5 : 4, "line-opacity": faint(1), "line-dasharray": [1.4, 1.5] }, layout: { "line-join": "round" } });
      if (g) gCredit(node, m);
      node._map = m;
    } finally { node._making = false; }
    [points, trail, opt] = node._last;
  }
  m._marks.forEach(x => x.remove());
  const all = [{ lng: SHOP[0], lat: SHOP[1], label: "Shop", cls: "shop" }, ...points];
  // a pin in someone's colour: a stop still to do wears it as its ring, a driver as his dot; a finished stop is green with a tick
  // p.id + opt.pick = the pin can be clicked (it selects its row); p.dim = not part of what is being looked at;
  // p.sel = the selected one; p.mark = "timed" (amber ring) | "warn" (red, "!"): never colour alone, the label says more.
  const pick = opt && opt.pick; node._mk = {};
  m._marks = all.map(p => { const e = el("div", { class: "mk" + (p.cls === "done" ? " under" : "") + (p.dim ? " dim" : "") + (p.sel ? " sel" : "") + (p.id && pick ? " can" : ""), onclick: p.id && pick ? ev => { ev.stopPropagation(); pick(p.id); } : null },
      el("div", { class: "mlabel" + (p.short != null ? " two" + (p.short ? "" : " nolab") : "") }, p.short != null ? [el("span", { class: "s" }, p.short), el("span", { class: "f" }, p.label)] : p.label),
      el("div", { class: "dot " + (p.cls || "") + (p.mark ? " " + p.mark : ""), style: p.color && p.cls !== "done" && p.mark !== "warn" ? (p.cls === "stop" ? "border-color:" : "background:") + p.color : null }, p.cls === "done" ? "✓" : p.mark === "warn" ? "!" : null));
    if (p.id) node._mk[p.id] = e;
    return new maplibregl.Marker({ element: e }).setLngLat([p.lng, p.lat]).addTo(m); });
  const lines = mapLines(trail), line = lines.flatMap(l => l.pts.map(t => [t[1], t[0]]));
  if (m.getSource("trail")) m.getSource("trail").setData(lineData(lines));
  // The view is fitted when the number of pins or lines changes, or, with opt.fitKey, ONLY when that key changes (a
  // refresh that moves a driver must not move the map under someone's hand). opt.fit = the points to fit (else all).
  const key = opt && opt.fitKey != null ? opt.fitKey : JSON.stringify([points.length, lines.length]);
  if (node._fit !== key && (points.length || line.length)) { node._fit = key; const b = new maplibregl.LngLatBounds();
    (opt && opt.fit ? [SHOP, ...opt.fit.map(p => [p.lng, p.lat])] : [...all.map(p => [p.lng, p.lat]), ...line]).forEach(c => b.extend(c));
    m.fitBounds(b, { padding: (opt && opt.pad) || 50, maxZoom: (opt && opt.maxZoom) || 14, duration: 0 }); }
}
// ---- Each shop driver's whole route for the day on the Deliveries map (owner 2026-12-03): one line per driver in his
// own colour, from the shop through every stop he has: the ones he has finished (in the order he finished them), then
// the ones still to do (in stop order). None of the colours is green (= delivered) or blue (= a Burq courier).
const DRV_COLORS = ["#6250d6", "#E8590C", "#C2255C", "#0C8599", "#7A5548"];
const driverColor = id => DRV_COLORS[Math.max(0, home.drivers.map(d => d.id).sort().indexOf(id)) % DRV_COLORS.length];
// The line follows the roads once Google has answered for exactly these stops in this order (the planner's own road
// call, so the same hourly cap); straight lines until then, and whenever Google is off. Asked again only when the
// list or its order changes, and at most once every 20 seconds per driver.
const RT = {};
function driverRoad(who_, stops) {
  const key = stops.map(o => o.id).join(","), c = RT[who_];
  if (c && c.key === key) return c.road;
  if (c && Date.now() - c.at < 20000) return null;
  RT[who_] = { key, road: null, at: Date.now() };
  if (stops.length && stops.length <= 25) call("dash_route_plan", { p_orders: stops.map(o => o.id), p_optimize: false }).then(r => {
    const road = r && !r.off && roadLine(r.lines); if (!road || RT[who_].key !== key) return;
    RT[who_].road = road; if (route.view === "deliveries" && !typing()) views.deliveries.update(); }).catch(() => {});
  return null;
}
const freshPos = d => d.pos && Date.now() - new Date(d.pos.at) < 20 * 60000;      // a pin only for a position under 20 minutes old
const livePoints = () => [
  ...home.drivers.filter(freshPos).map(d => ({ ...d.pos, label: d.name.split(" ")[0] + " · " + fmtTime(d.pos.at), color: driverColor(d.id) })),
  // an older position is not shown as live: a hollow grey pin that says when he was last seen there
  ...home.drivers.filter(d => d.pos && !freshPos(d)).map(d => ({ ...d.pos, label: d.name.split(" ")[0] + " · last seen " + fmtTime(d.pos.at), cls: "old" })),
  ...home.orders.filter(o => o.status === "out" && o.delivery && o.delivery.provider === "burq" && o.delivery.lat).map(o => ({ lat: o.delivery.lat, lng: o.delivery.lng, label: "Burq · " + (who(o) || ordNo(o.order)), cls: "b" }))];
function driverPick(o) {
  const d = o.delivery;
  return el("select", { class: "in", "aria-label": "Driver for " + ordNo(o.order), disabled: busy, onclick: e => e.stopPropagation(), onchange: e => e.target.value === "-" ? act(o, "unassign") : e.target.value && act(o, "assign", { driver_id: e.target.value }) },
    el("option", { value: "" }, d ? "Driver: " + d.driver : "Assign a driver"), home.drivers.map(x => el("option", { value: x.id }, x.name)), d && el("option", { value: "-" }, "No driver"));
}
const canPlan = o => o.fulfil === "delivery" && ["received", "preparing", "ready"].includes(o.status) && !burqLive(o);

// ---- Routes (owner 2026-11-30): one shop driver, several stops, in driving order. The app proposes the order, staff
// can move stops, and one button sends the whole route to the driver's page. Nothing reaches a customer here: each
// buyer hears "on its way" when the driver starts THEIR stop.
// The order: stops with a morning / "before" time first, "after 3" last, and every "any time" stop slipped in where it
// adds the fewest miles. Miles are straight lines from the map points (free and instant; roads are longer).
const SHOP_AT = { lat: SHOP[1], lng: SHOP[0] };
const stopAt = o => o.recipient && o.recipient.lat ? { lat: +o.recipient.lat, lng: +o.recipient.lng } : null;
function milesBetween(a, b) {
  const R = 3958.8, r = x => x * Math.PI / 180, dLat = r(b.lat - a.lat), dLng = r(b.lng - a.lng);
  return 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLng / 2) ** 2));
}
function windowRank(o) {      // 0 = morning / before noon, 1 = before 1-5pm, 2 = any time, 3 = after 3 / evening
  const w = (o.due_window || "").toLowerCase();
  if (/after\s*[3-9]|evening/.test(w)) return 3;
  if (/\b(before|by)\s*(12|noon|9|10|11)|morning/.test(w)) return 0;
  if (/\b(before|by)\s*[1-5]\b/.test(w)) return 1;
  return 2;
}
function bestRoute(list) {
  const gap = (a, b) => a && b ? milesBetween(a, b) : 4;      // a stop with no map point counts as 4 miles from anything
  const chain = (from, xs) => {                                // nearest next stop, again and again
    const out = []; xs = xs.slice(); let cur = from;
    while (xs.length) { let k = 0; xs.forEach((x, i) => { if (gap(cur, stopAt(x)) < gap(cur, stopAt(xs[k]))) k = i; }); const x = xs.splice(k, 1)[0]; out.push(x); cur = stopAt(x) || cur; }
    return out;
  };
  const by = r => list.filter(o => windowRank(o) === r), tail = xs => xs.length && stopAt(xs[xs.length - 1]) || SHOP_AT;
  let route = chain(SHOP_AT, by(0));
  route = route.concat(chain(tail(route), by(1)));
  for (const s of chain(SHOP_AT, by(2))) {
    let best = route.length, cost = Infinity;
    for (let i = 0; i <= route.length; i++) {
      const p = i ? stopAt(route[i - 1]) : SHOP_AT, n = route[i] ? stopAt(route[i]) : null, c = gap(p, stopAt(s)) + (route[i] ? gap(stopAt(s), n) - gap(p, n) : 0);
      if (c < cost) { cost = c; best = i; }
    }
    route.splice(best, 0, s);
  }
  return route.concat(chain(tail(route), by(3)));
}
const routeMiles = xs => { let cur = SHOP_AT, m = 0; for (const o of xs) { const a = stopAt(o); if (a) { m += milesBetween(cur, a); cur = a; } } return m; };
// Drive minutes to each stop. Straight away an estimate (straight line x 1.35 at 28 mph, + 2 minutes); a moment later
// Google's road time takes its place when the shop's Google key may use the Routes API (dash_route_plan, one request
// per look). With no timed stop on the list Google may also pick the stop order (p.opt, set by a fresh proposal).
const estLeg = (a, b) => a && b ? Math.max(3, Math.round(milesBetween(a, b) * 1.35 / 28 * 60 + 2)) : 15;
const DWELL = 5;      // minutes at each door
function planLegs(stops) {
  const p = D.plan, key = stops.map(o => o.id).join(",");
  if (!p.legs || p.legs.key !== key) {
    let cur = SHOP_AT;
    p.legs = { key, src: "estimate", mins: stops.map(o => { const a = stopAt(o), m = estLeg(cur, a); cur = a || cur; return m; }) };
    clearTimeout(p.t);
    const opt = !!p.opt && stops.length > 2 && stops.every(o => windowRank(o) === 2); p.opt = false;
    if (!p.googleOff && stops.length) p.t = setTimeout(() => roadTimes(key, opt), opt ? 50 : 1200);
  }
  return p.legs;
}
async function roadTimes(key, optimize) {
  const p = D.plan;
  if (!p.ids || p.ids.join(",") !== key) return;
  try {
    const r = await call("dash_route_plan", { p_orders: p.ids, p_optimize: optimize });
    if (r.off || !Array.isArray(r.legs)) { p.googleOff = true; return; }      // not switched on: stay with the estimate
    if (!p.ids || p.ids.join(",") !== key) return;                              // the route changed while Google was answering
    if (optimize && Array.isArray(r.order) && r.order.length === p.ids.length) p.ids = r.order.map(i => p.ids[i]);
    p.legs = { key: p.ids.join(","), src: "google", mins: r.legs, miles: r.miles, road: roadLine(r.lines) }; show();
  } catch (e) { p.googleOff = true; }
}
// Google's road line for the route: one encoded line per leg (shop -> stop 1 -> stop 2 ...), joined into [[lat, lng], …].
// Null when Google sent none: the map then joins the pins with straight lines, as before.
function decodeLine(s) {
  const out = []; let i = 0, lat = 0, lng = 0;
  const next = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < s.length); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { lat += next(); lng += next(); out.push([lat / 1e5, lng / 1e5]); }
  return out;
}
function roadLine(lines) {
  if (!Array.isArray(lines) || !lines.length || lines.some(x => typeof x !== "string" || !x)) return null;
  try { const pts = lines.flatMap(decodeLine); return pts.length > 1 && pts.every(p => Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180) ? pts : null; } catch (e) { return null; }
}
// The latest time a stop may arrive, from its window ("Before 12 PM", "Morning", "Before 3 PM"), or null.
function deadline(o) {
  const w = (o.due_window || "").toLowerCase(), m = w.match(/\b(?:before|by)\s*(\d{1,2})/);      // "Before 12 PM", "by 3pm"
  let h = m ? +m[1] : /\bmorning\b|\bnoon\b/.test(w) ? 12 : null;      // \b: "afternoon" is not "noon"
  if (h == null || !o.due_date) return null;
  if (h <= 7) h += 12;
  return new Date(`${o.due_date}T${String(h).padStart(2, "0")}:00:00`).getTime();
}
const hourName = ms => fmtTime(new Date(ms).toISOString()).replace(":00", "");
// A shop driver is on the road and this stop's arrival time is past its window.
const lateFor = o => { const d = o.delivery, by = open_(o) && d && d.provider === "own" && d.eta ? deadline(o) : null; return by && new Date(d.eta).getTime() > by ? `Late for ${hourName(by)}: now about ${fmtTime(d.eta)}` : ""; };
const WINDOW_TAG = ["Morning", "Timed", "", "After 3"];
async function dispatchRoute() {
  const p = D.plan;
  if (busy || !p.driver || !p.ids || !p.ids.length) return;
  busy = true; show();
  try {
    const r = await call("dash_dispatch", { p_driver: p.driver, p_orders: p.ids, p_legs: p.legs && p.legs.key === p.ids.join(",") ? p.legs.mins : null });
    await refresh(); p.ids = null;      // shown again from what the database now holds
    toast(`Route sent to ${r.driver}: ${r.stops} stop${r.stops === 1 ? "" : "s"}` + (r.texted ? ". A text is on its way to their phone." : ""));
  } catch (e) { toast("Not sent: " + e.message, true); }
  finally { busy = false; show(); }
}
// The "Plan a route" card. `cand` = today's (or tomorrow's) open deliveries that are not with Burq.
function routePlanner(cand) {
  const p = D.plan, byId = new Map(cand.map(o => [o.id, o])), drv = home.drivers.find(d => d.id === p.driver);
  const pick = el("select", { class: "in", "aria-label": "Driver for this route", disabled: busy, onchange: e => { p.driver = e.target.value; p.ids = null; show(); } },
    el("option", { value: "" }, "Choose a driver"), home.drivers.map(d => el("option", { value: d.id, selected: d.id === p.driver }, d.name)));
  if (!drv) return el("section", { class: "card plan" }, el("h2", {}, "Plan a route"), el("div", { class: "acts" }, pick),
    el("p", { class: "sub" }, cand.length ? `${cand.length} deliver${cand.length === 1 ? "y" : "ies"} could go on a route. Pick who is driving and the app puts the stops in order.` : "Nothing is waiting for a driver."));
  if (!p.ids) {      // start from the route this driver already has, else propose one from everything not with another driver
    const sent = cand.filter(o => o.delivery && o.delivery.driver_id === drv.id && o.delivery.stop).sort((a, b) => a.delivery.stop - b.delivery.stop);
    p.ids = (sent.length ? sent : bestRoute(cand.filter(o => !o.delivery || o.delivery.driver_id === drv.id))).map(o => o.id);
    p.opt = !sent.length;      // a fresh proposal: Google may pick the order (when no stop is timed)
  }
  p.ids = p.ids.filter(id => byId.has(id));      // delivered, cancelled or given to Burq meanwhile
  const stops = p.ids.map(id => byId.get(id)), rest = cand.filter(o => !p.ids.includes(o.id));
  // when each stop would be reached if the driver left now, and whether that is too late for its window
  const legs = planLegs(stops), arrive = []; { let t = Date.now(); for (const m of legs.mins) { t += m * 60000; arrive.push(t); t += DWELL * 60000; } }
  const tooLate = i => { const by = deadline(stops[i]); return by && stops[i].due_date === home.today && arrive[i] > by ? by : 0; };
  const move = (i, by) => { const j = i + by; if (j < 0 || j >= p.ids.length) return; [p.ids[i], p.ids[j]] = [p.ids[j], p.ids[i]]; show(); };
  const ib = (label, title, fn, off) => el("button", { class: "btn s q rt-b", type: "button", title, "aria-label": title, disabled: busy || off, onclick: e => { e.stopPropagation(); fn(); } }, label);
  const line = (o, i) => el("div", { class: "rt-row" + (i == null ? "" : " stop"), "data-id": o.id },
    i == null ? null : el("span", { class: "rt-grip", title: "Drag to move this stop", "aria-hidden": "true" }, "⠿"), i == null ? null : el("span", { class: "rt-n" }, String(i + 1)),
    el("div", { class: "grow", role: "button", tabindex: 0, onclick: () => openOrder(o.id) }, el("b", {}, who(o) || ordNo(o.order)),
      el("small", {}, [o.recipient ? [o.recipient.address, o.city].filter(Boolean).join(", ") : "No address", !stopAt(o) && "not on the map"].filter(Boolean).join(" · ")),
      el("small", {}, [o.status === "ready" ? "Ready" : o.status === "preparing" ? "Being made" : "Not started", o.due_window, i == null && o.delivery && o.delivery.driver ? "with " + o.delivery.driver : "",
        i != null && D.day === "today" && arrive[i] ? "about " + fmtTime(new Date(arrive[i]).toISOString()) + " if leaving now" : ""].filter(Boolean).join(" · "))),
    i != null && tooLate(i) ? el("span", { class: "tag b", title: "Leaving now, this stop would be reached after its time. Move it up, or send it by Burq." }, "Late for " + hourName(tooLate(i)))
      : WINDOW_TAG[windowRank(o)] && el("span", { class: "tag w" }, WINDOW_TAG[windowRank(o)]),
    i == null ? ib("+ Add", "Add " + (who(o) || ordNo(o.order)) + " to the route", () => { p.ids.push(o.id); show(); })
      : [ib("↑", "Move up", () => move(i, -1), i === 0), ib("↓", "Move down", () => move(i, 1), i === stops.length - 1), ib("✕", "Take off the route", () => { p.ids.splice(i, 1); show(); })]);
  // Drag a stop by its handle (mouse or finger): the rows move as you drag, the new order is kept when you let go.
  const list = el("div", { class: "rt-stops" }, stops.map(line));
  list.addEventListener("pointerdown", e => {
    const grip = e.target.closest(".rt-grip"), row = grip && grip.closest(".rt-row");
    if (!row || busy) return;
    e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch (x) {} row.classList.add("drag");
    const rows = () => [...list.querySelectorAll(".rt-row.stop")];
    const drag = ev => {
      const over = rows().find(r => r !== row && ev.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
      if (over) { if (over.previousElementSibling !== row) list.insertBefore(row, over); } else list.append(row);
      rows().forEach((r, k) => { r.querySelector(".rt-n").textContent = String(k + 1); });
    };
    const drop = () => { grip.removeEventListener("pointermove", drag); grip.removeEventListener("pointerup", drop); grip.removeEventListener("pointercancel", drop);
      p.ids = rows().map(r => r.dataset.id); show(); };
    grip.addEventListener("pointermove", drag); grip.addEventListener("pointerup", drop); grip.addEventListener("pointercancel", drop);
  });
  const same = stops.length && stops.every((o, i) => o.delivery && o.delivery.driver_id === drv.id && o.delivery.stop === i + 1)
    && !cand.some(o => !p.ids.includes(o.id) && o.delivery && o.delivery.driver_id === drv.id && o.delivery.stop);
  const first = drv.name.split(" ")[0], miles = routeMiles(stops);
  // the latest the driver can leave the shop and still reach every timed stop (from the same minutes as above)
  let leaveBy = null; { let acc = 0; stops.forEach((o, i) => { acc += legs.mins[i]; const by = deadline(o); if (by) leaveBy = Math.min(leaveBy == null ? Infinity : leaveBy, by - acc * 60000); acc += DWELL; }); }
  const unmade = stops.filter(o => o.status !== "ready");
  return el("section", { class: "card plan" }, el("div", { class: "row plan-h" }, el("h2", { class: "grow" }, "Route draft for " + first),
      B("Close draft", dcCloseDraft, "s q", { title: "Leave the draft. Nothing is sent and the driver's route stays as it is." })),
    el("div", { class: "acts" }, pick,
      stops.length > 2 && el("button", { class: "btn s q", type: "button", disabled: busy, title: "Put the stops back in the order the app suggests", onclick: () => { p.ids = bestRoute(stops).map(o => o.id); p.opt = true; p.legs = null; show(); } }, "Best order"),
      stops.length > 1 && el("button", { class: "btn s q", type: "button", disabled: busy, title: "Drive the same stops the other way round", onclick: () => { p.ids.reverse(); show(); } }, "Reverse")),
    stops.length ? list : el("p", { class: "sub" }, "No stops on this route yet. Add some from the list below."),
    stops.length ? el("div", { class: "acts" },
      el("button", { class: "btn p", type: "button", disabled: busy || same, onclick: dispatchRoute }, same ? `${first} has this route` : stops.some(o => o.delivery && o.delivery.driver_id === drv.id && o.delivery.stop) ? `Update ${first}'s route` : `Send route to ${first}`),
      el("small", { class: "sub" }, `${stops.length} stop${stops.length === 1 ? "" : "s"}` + (legs.src === "google" && legs.miles ? ` · ${legs.miles} road miles` : miles ? ` · about ${miles < 10 ? miles.toFixed(1) : Math.round(miles)} miles in a straight line` : "")
        + ` · about ${Math.round(legs.mins.reduce((a, m) => a + m + DWELL, 0))} minutes (${legs.src === "google" ? "Google road times" : "estimated"})`)) : null,
    stops.some((o, i) => tooLate(i)) ? el("small", { class: "rt-late" }, "Leaving now, " + stops.filter((o, i) => tooLate(i)).map(o => who(o) || ordNo(o.order)).join(", ") + " would arrive after the promised time. Move it up the route or send it by Burq.") : null,
    leaveBy && leaveBy > Date.now() && !stops.some((o, i) => tooLate(i)) ? el("small", { class: "rt-leave" }, `Leave the shop by ${fmtTime(new Date(leaveBy).toISOString())} to reach every timed stop on time (${legs.src === "google" ? "Google road times" : "estimated drive times"}, ${DWELL} minutes at each door).`) : null,
    unmade.length ? el("small", { class: "sub" }, `${unmade.length} of ${stops.length} stop${stops.length === 1 ? " is" : "s are"} not made yet (${unmade.slice(0, 4).map(o => (who(o) || ordNo(o.order)).split(" ")[0]).join(", ")}${unmade.length > 4 ? "…" : ""}). The route can be planned and sent now; the driver app asks before starting a stop the shop has not marked ready.`) : null,
    stops.length && !same && driverNow(drv.id).out ? el("small", { class: "rt-road" }, `${first} is on the road now. Stops added here are not in the car: ${first} has to come back to the shop for them, and the times below do not count that trip.`) : null,
    stops.length ? el("small", { class: "sub" }, same ? `${first} has exactly this route.` : `This is a draft: ${first} sees nothing new until you press the green button. Each customer is told "on its way" only when ${first} starts their stop.`) : null,
    rest.length ? [el("h3", { class: "rt-h" }, "Not on this route"), rest.map(o => line(o, null))] : null);
}
// Owner only (the database gives a driver's position to nobody else): where each shop driver was last seen, and what
// he did today. A driver is followed while he has stops left on his route and the BT Driver app is sharing.
// What each driver's PHONE last said about its location sharing (045, owner only): one word, never a position.
// Without it a phone that is not sharing looks the same as a driver who is simply not out.
const GEO = { rows: [], at: 0, busy: false, sig: "" };
async function loadGeo() {
  if (!isOwner() || GEO.busy || Date.now() - GEO.at < 20000) return;
  GEO.busy = true;
  try { const r = await call("dash_driver_status", {}), sig = JSON.stringify(r); GEO.at = Date.now(); if (sig !== GEO.sig) { GEO.sig = sig; GEO.rows = r || []; if (route.view === "deliveries" && !typing()) views.deliveries.update(); } } catch (e) { /* next round */ }
  GEO.busy = false;
}
setInterval(() => { if (home && route.view === "deliveries" && document.visibilityState === "visible") loadGeo(); }, 30000);
function geoSay(g) {
  if (!g) return null;
  const left = g.left > 0, ago = iso => Math.round((Date.now() - new Date(iso)) / 60000);
  if (!g.at) return left ? { bad: true, text: "His phone has not reported in yet. Ask him to open the BT Driver app." } : null;
  const when = ago(g.at) < 2 ? "just now" : fmtStamp(g.at), heard = ` (his phone said so ${when})`;
  if (g.state === "off") return { bad: true, text: "Location sharing is switched OFF in his BT Driver app. He turns it on with \"Turn on\" at the top of the app." + heard };
  if (g.state === "denied") return { bad: true, text: "His phone is blocking location for BT Driver. On the iPhone: Settings > BT Driver > Location > While Using the App." + heard };
  if (!left) return null;
  if (!g.app) return { bad: true, text: "He is using the driver page in a web browser, not the BT Driver app. A browser shares only while a delivery is on its way and the page stays on screen." + heard };
  if (g.state === "on") { const p = g.last_point ? ago(g.last_point) : null;
    return p != null && p < 3 ? { bad: false, text: "His phone is sharing its location." }
      : ago(g.at) < 2 ? { bad: false, text: "His phone says it is sharing. Waiting for the next position." }
      : { bad: true, text: `The app said it was sharing ${when}, but ${g.last_point ? "no position has arrived since " + fmtStamp(g.last_point) : "no position has ever arrived"}. If he closed BT Driver, he needs to open it again.` }; }
  if (g.state === "asking") return { bad: ago(g.at) >= 2, text: "His phone is waiting for its first location fix" + (ago(g.at) >= 2 ? ` since ${when}.` : ".") };
  if (g.state === "weak") return { bad: true, text: "His phone cannot get a location fix right now." + heard };
  return { bad: true, text: `BT Driver is not following his phone although he has ${g.left} stop${g.left === 1 ? "" : "s"} left. Ask him to open the app.` + heard };
}
// ------------------------------------------------------------------------------------------ Register (walk-in sales)
// Owner 2026-11-30: ringing up a walk-in in Hana is slow because every item is typed. Here a sale is built with one-tap
// buttons (and the website's arrangements with their prices); "Send to Hana register" then puts it on HANA'S own
// Cash & Carry screen (a small window on this PC, loop/register_window.py), where Hana works out the tax and Hana's
// Pay button runs the card reader. This screen never takes a payment.
// On the main shop PC it talks to that PC's own local server. On ANY OTHER signed-in computer (the front counter, a
// phone) the same requests go through the database to the main shop PC (loop/register_remote.py), which does the Hana
// part: REG_FAR. Only item names, amounts and prices travel; a request not picked up in 25 s is cancelled.
const RG = { lines: [], presets: null, q: "", hits: [], sizes: null, busy: false, said: null, edit: null, up: true };
const REG_FAR = !ON_SHOP_PC || /[?&]far=1\b/.test(location.search), REG_PC = "the main shop PC";      // dash.html?far=1 on the shop PC = behave as another computer would (for testing)
const regApi = async (path, body) => { const r = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }); return r.json(); };
const regAsk = (action, items, expect) => REG_FAR ? call("dash_register", { p_action: action, p_items: items, p_expect: expect || "" }) : regApi("/api/register", { action, expect, items });
const regStatus = id => REG_FAR ? call("dash_register_status", { p_id: id }) : regApi("/api/register/status?id=" + id);
const regPresets = async () => { if (!REG_FAR) return regApi("/api/register/presets"); const r = await call("dash_register_presets"); RG.up = r.up !== false; return r; };
// The one-tap buttons are shown in groups (owner's price board, 2026-11-30). A button's group is its item code, which is
// also the code typed into Hana; a button with any other code goes under "Other".
const RG_GROUPS = [["FSC", "Mixed arrangements (Florist Choice)"], ["ROSE", "Ramos rose bouquets"], ["STEM", "Single stems"], ["ADDON", "Add-ons"]];
function regGroups(list) {
  const known = RG_GROUPS.map(([code, title]) => [title, list.filter(p => p.code === code)]).filter(g => g[1].length);
  const rest = list.filter(p => !RG_GROUPS.some(g => g[0] === p.code));
  return rest.length ? [...known, [known.length ? "Other" : "", rest]] : known;
}
function regAdd(code, name, price) {
  price = Math.round(Number(price) * 100) / 100;
  if (!name || !(price > 0)) return toast("That item needs a name and a price", true);
  const same = RG.lines.find(l => l.name === name && l.price === price);
  if (same) same.qty = Math.min(99, same.qty + 1); else RG.lines.push({ code, name, price, qty: 1 });
  RG.said = null; views.register.update();
}
const regSub = () => RG.lines.reduce((a, l) => a + l.price * l.qty, 0);
// ---- The sale's customer (optional; owner 2026-11-30). An existing customer is suggested while the name is typed (from
// 3 letters, or 4 digits of a mobile); a new one needs a name, and a mobile or email if the shop is to reach them later.
// It is saved only once the sale is on Hana (paid through Pay, or put on the register): dash_register_customer, which
// ties the walk-in sale that arrives from Hana to this person. Offers = a yes the customer gave out loud: recorded, never
// assumed, and nothing is sent because of it.
const regTel = v => { const d = String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(v || ""); };
const regDigits = v => String(v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const regCustNew = () => ({ id: null, name: "", phone: "", email: "", had: {}, hits: [], sms: false, mail: false, orders: null, last: null, known: {} });
let regFindT = 0, regFindN = 0;
function regCustType(v) {
  const c = RG.cust; if (!c) return;
  if (c.id) { Object.assign(c, regCustNew(), { name: v }); views.register.cph.value = ""; views.register.cem.value = ""; }      // typing over a picked person = someone else
  c.name = v; clearTimeout(regFindT); const q = v.trim(), n = ++regFindN;
  if (q.length < 3) c.hits = [];
  else regFindT = setTimeout(async () => { try { const hits = await call("dash_customer_find", { p_q: q }); if (n === regFindN && RG.cust && !RG.cust.id) { RG.cust.hits = hits || []; views.register.drawCust(); } } catch (e) { /* suggestions are a help, not a need */ } }, 220);
  views.register.drawCust();
}
function regCustPick(h) {
  const v = views.register;
  RG.cust = { ...regCustNew(), id: h.id, name: h.name || "", phone: h.phone || "", email: h.email || "", had: { phone: !!h.phone, email: !!h.email }, orders: h.orders, last: h.last, known: { sms: h.offers_sms, mail: h.offers_email } };
  v.cq.value = h.name || ""; v.cph.value = h.phone ? regTel(h.phone) : ""; v.cem.value = h.email || ""; v.drawCust();
}
function regCustBad() {        // a sentence when the customer box cannot be saved as it stands, else ""
  const c = RG.cust; if (!c) return "";
  const name = (c.name || "").trim(), d = regDigits(c.phone), mail = (c.email || "").trim();
  if (!c.id && !name && !d && !mail) return "";                                  // opened and left empty: no customer
  if (!c.id && name.replace(/[^a-z]/gi, "").length < 2) return "Type the customer's name (or remove the customer).";
  if (d && d.length !== 10) return "The customer's mobile needs 10 digits (or clear it).";
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) return "The customer's email does not look right (or clear it).";
  return "";
}
async function regCustSave(total, invoice) {
  const c = RG.cust; RG.custSaid = null;
  if (!c || (!c.id && !(c.name || "").trim())) return;
  try {
    const r = await call("dash_register_customer", { p_sale: { customer: c.id || "", name: (c.name || "").trim(), phone: c.had.phone ? "" : regDigits(c.phone), email: c.had.email ? "" : (c.email || "").trim(),
      invoice: invoice || "", total: total || "", offers_sms: !!c.sms && regDigits(c.phone).length === 10, offers_email: !!c.mail && !!(c.email || "").trim() } });
    RG.custSaid = { ok: true, name: r.name || c.name, fresh: r.new, tied: r.attached };
    const v = views.register; RG.cust = null; v.cq.value = ""; v.cph.value = ""; v.cem.value = "";
  } catch (e) { RG.custSaid = { ok: false, why: e.message || "The customer was not saved." }; }
}
function keepFocus(box, fn) {      // a redraw that moves the box being typed in must not take the cursor out of it
  const a = document.activeElement, k = a && box && box.contains(a) ? a : null; let p = null; try { p = k && k.selectionStart; } catch (e) { /* number / email boxes */ }
  fn();
  if (k && document.contains(k) && document.activeElement !== k) { k.focus(); try { if (p != null) k.setSelectionRange(p, p); } catch (e) { /* same */ } }
}
async function regSend(action) {
  if (RG.busy) return;
  if (action === "pay" || action === "fill") { const bad = regCustBad(); if (bad) return toast(bad, true); }
  // "pay" = our Pay button: the sale goes on Hana's register (unless this very sale was just sent there) and Hana's own
  // Pay + Process Payment are clicked for you, which wakes the card reader. It waits up to 4 minutes for the card.
  const onHana = action === "pay" && RG.said && RG.said.ok && RG.said.action === "fill" && RG.said.total ? RG.said.total : "";
  RG.busy = true; RG.said = { wait: action === "pay" ? "Sending it to the card reader… the reader will show the amount: have the customer tap or insert the card." : action === "fill" ? "Putting it on Hana's register…" : action === "clear" ? "Clearing Hana's register…" : "Opening the Hana register…" }; views.register.update();
  try {
    const r = await regAsk(action, RG.lines.map(l => ({ code: l.code, name: l.name, qty: l.qty, price: l.price })), onHana);
    if (!r.ok) { if (r.down) RG.up = false; throw new Error(r.why || "The Hana register could not be reached"); }
    RG.up = true;
    let got = null;
    const step = REG_FAR ? 800 : 350, tries = Math.ceil((action === "pay" ? 340000 : REG_FAR ? 100000 : 42000) / step);      // far: the database ends the wait itself
    for (let i = 0; i < tries && !got; i++) { await new Promise(k => setTimeout(k, step)); const s = await regStatus(r.id).catch(e => { if (!REG_FAR) throw e; return { waiting: true }; }); if (!s.waiting) got = s; }
    if (!got) throw new Error(action === "pay" ? (REG_FAR ? "No answer from the main shop PC yet. Before doing anything else, look in Hana (Orders) whether this sale is there as paid: the card may or may not have been charged."
      : "No answer from the Hana register window yet. Look at it before doing anything else: the card may or may not have been charged.") : "The Hana register window did not answer. Look at it: it may be loading or asking you to sign in.");
    if (got.down) RG.up = false;
    RG.said = { ...got, action };
    if (action === "fill" && got.ok) { RG.sent = RG.lines.map(l => ({ ...l })); await regCustSave(got.total, ""); }      // finished in Hana by hand: tied by amount and time
    if (action === "pay" && got.paid) { RG.paid = { amount: got.amount, lines: RG.lines.length, at: Date.now() }; RG.lines = []; await regCustSave(got.amount || got.total, got.invoice); }
  } catch (e) { RG.said = { ok: false, why: e.message, action }; }
  RG.busy = false; views.register.update();
}
views.register = { title: "Register", icon: "register", mount(box) {
  this.left = el("div", { class: "card rgl" }); this.right = el("div", { class: "card rgr" });
  this.find = el("input", { class: "in", type: "search", placeholder: "Find an arrangement from the website…", "aria-label": "Find a website arrangement",
    oninput: e => { RG.q = e.target.value; RG.sizes = null; RG.hits = catFind(RG.q).filter(p => !p.plain); this.update(); } });
  this.cn = el("input", { class: "in grow", type: "text", maxlength: 120, placeholder: "Something else (name)", "aria-label": "Item name" });
  this.cp = el("input", { class: "in", type: "number", min: "0", step: "0.01", inputmode: "decimal", placeholder: "$", style: "max-width:110px", "aria-label": "Item price",
    onkeydown: e => { if (e.key === "Enter") this.custom(); } });
  // the customer box's own fields are made once, so a redraw never wipes what is being typed
  this.cq = el("input", { class: "in", type: "text", maxlength: 80, autocomplete: "off", placeholder: "Customer's name (or their mobile, to look them up)", "aria-label": "Customer's name", oninput: e => regCustType(e.target.value) });
  this.cph = el("input", { class: "in", type: "tel", inputmode: "tel", maxlength: 20, autocomplete: "off", placeholder: "Mobile", "aria-label": "Customer's mobile", oninput: e => { if (RG.cust) { RG.cust.phone = e.target.value; this.drawCust(); } } });
  this.cem = el("input", { class: "in grow", type: "text", inputmode: "email", maxlength: 120, autocomplete: "off", placeholder: "Email (optional)", "aria-label": "Customer's email", oninput: e => { if (RG.cust) { RG.cust.email = e.target.value; this.drawCust(); } } });
  this.custBox = el("div", { class: "rgc" });
  if (RG.cust) { this.cq.value = RG.cust.name || ""; this.cph.value = RG.cust.phone ? regTel(RG.cust.phone) : ""; this.cem.value = RG.cust.email || ""; }
  box.append(el("div", { class: "headline" }, el("h1", {}, "Register"), el("small", { class: "sub" }, REG_FAR ? "Walk-in sales: build it here, the card reader takes the card through Hana" : "Walk-in sales: build it here, the card is taken on Hana's register")), el("div", { class: "rg" }, this.left, this.right));
  catLoad().then(() => { if (route.view === "register") this.update(); });
  if (!RG.presets || REG_FAR) regPresets().then(r => { RG.presets = r.items || []; if (route.view === "register") this.update(); }).catch(() => { RG.presets = RG.presets || []; this.update(); });
  this.update();
}, custom() {
  regAdd("ITEM", this.cn.value.trim(), this.cp.value); if (this.cn.value.trim() && Number(this.cp.value) > 0) { this.cn.value = ""; this.cp.value = ""; this.cn.focus(); }
}, editor() {
  const rows = RG.edit, inp = (r, k, more) => el("input", { class: "in" + (k === "name" ? " grow" : ""), value: r[k], ...more, oninput: e => { r[k] = e.target.value; } });
  const grp = r => { const s = el("select", { class: "in", "aria-label": "Group", style: "max-width:150px", onchange: e => { r.code = e.target.value; } },
    [...RG_GROUPS, ["ITEM", "Other"]].map(([code, title]) => el("option", { value: code }, title.replace(/ \(.*/, ""))));
    s.value = RG_GROUPS.some(g => g[0] === r.code) ? r.code : "ITEM"; return s; };
  return el("div", { class: "rge" }, el("b", {}, "One-tap buttons"), rows.map((r, i) => el("div", { class: "row" }, grp(r), inp(r, "name", { type: "text", maxlength: 120, placeholder: "Name on the button", "aria-label": "Button name" }),
      inp(r, "price", { type: "number", min: "0", step: "0.01", placeholder: "$", style: "max-width:110px", "aria-label": "Price" }), B("Remove", () => { rows.splice(i, 1); this.update(); }, "s q"))),
    el("div", { class: "acts" }, B("Add a button", () => { rows.push({ code: "ITEM", name: "", price: "" }); this.update(); }, "s"),
      B("Save", async () => { try { const r = await regApi("/api/register/presets", { items: rows.filter(x => String(x.name).trim()).map(x => ({ code: x.code || "ITEM", name: String(x.name).trim(), qty: 1, price: Number(x.price) })) });
          if (!r.ok) throw new Error(r.why); RG.presets = r.items; RG.edit = null; toast("Buttons saved"); } catch (e) { toast(e.message || "Not saved", true); } this.update(); }, "s p"),
      B("Cancel", () => { RG.edit = null; this.update(); }, "s q")));
}, drawCust() {
  const c = RG.cust;
  keepFocus(this.custBox, () => {
    if (!c) return this.custBox.replaceChildren(el("button", { class: "lnk", type: "button", onclick: () => { RG.cust = regCustNew(); RG.custSaid = null; this.cq.value = ""; this.cph.value = ""; this.cem.value = ""; this.update(); this.cq.focus(); } }, "+ Add a customer (optional)"));
    const d = regDigits(c.phone), hasTel = d.length === 10, hasMail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test((c.email || "").trim());
    this.cph.readOnly = !!(c.id && c.had.phone); this.cem.readOnly = !!(c.id && c.had.email);
    const tick = (key, on, text) => el("label", {}, el("input", { type: "checkbox", checked: on ? "" : null, onchange: e => { c[key] = e.target.checked; } }), el("span", {}, text));
    this.custBox.replaceChildren(
      el("div", { class: "row" }, el("b", { class: "grow" }, "Customer"), el("button", { class: "lnk", type: "button", onclick: () => { RG.cust = null; this.drawCust(); } }, "Remove")),
      this.cq,
      c.id ? el("small", { class: "sub" }, `Already a customer${c.orders ? `: ${c.orders} order${c.orders === 1 ? "" : "s"}` + (c.last ? `, last ${fmtDate(c.last)}` : "") : ""}. Type over the name to choose someone else.`)
        : c.hits.length ? el("div", { class: "rgs" }, c.hits.map(h => el("button", { class: "rgh", type: "button", onclick: () => regCustPick(h) }, el("span", {}, h.name || "(no name)"),
            el("i", {}, [h.phone ? regTel(h.phone) : h.email || "", h.orders ? `${h.orders} order${h.orders === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ")))))
        : (c.name || "").trim().length >= 3 ? el("small", { class: "sub" }, "Nobody by that name yet: this will be a new customer.") : null,
      el("div", { class: "row" }, this.cph, this.cem),
      hasTel && (c.known.sms ? el("small", { class: "sub" }, "Already said yes to offers by text ✓") : tick("sms", c.sms, "Said yes to offers by text. Ask: “Can we text you our offers now and then?”")),
      hasMail && (c.known.mail ? el("small", { class: "sub" }, "Already said yes to offers by email ✓") : tick("mail", c.mail, "Said yes to offers by email")),
      !c.id && !hasTel && !hasMail && el("small", { class: "sub" }, "Add a mobile or an email if you want to be able to reach them later."));
  });
}, update() {
  if (!this.left) return;
  keepFocus(this.left.parentNode, () => this.redraw());
}, redraw() {
  const s = RG.said, sub = regSub(), tax = Math.round(sub * 6) / 100;
  this.drawCust();
  this.left.replaceChildren(
    RG.edit ? this.editor() : [regGroups(RG.presets || []).map(([title, list]) => [title && el("b", { class: "rgg" }, title),
        el("div", { class: "rgp" }, list.map(p => el("button", { class: "rgb", type: "button", onclick: () => regAdd(p.code, p.name, p.price) }, el("b", {}, p.name), el("span", {}, money(p.price)))))]),
        !RG.presets && el("small", { class: "sub" }, "Loading the buttons…"),
      isOwner() && !REG_FAR && el("button", { class: "lnk", type: "button", onclick: () => { RG.edit = (RG.presets || []).map(p => ({ ...p })); this.update(); } }, "Change these buttons"),
      REG_FAR && el("small", { class: "sub" }, `The one-tap buttons are changed on ${REG_PC}.`)],
    el("div", { class: "rgs" }, this.find,
      RG.sizes ? el("div", { class: "rgz" }, el("b", {}, RG.sizes.t), el("div", { class: "acts" }, RG.sizes.v.map(v => B(`${v[0]} · ${money(v[1])}`, () => { regAdd("WEB", RG.sizes.t + " - " + v[0], v[1]); }, "s")), B("Back", () => { RG.sizes = null; this.update(); }, "s q")))
        : RG.hits.map(p => el("button", { class: "rgh", type: "button", onclick: () => { if (p.v.length > 1) { RG.sizes = p; this.update(); } else if (p.v.length === 1) regAdd("WEB", p.t, p.v[0][1]); else toast("That arrangement has no price on the website: type it below", true); } },
            p.i && el("img", { src: p.i, alt: "", loading: "lazy" }), el("span", {}, p.t), el("i", {}, p.from === p.to ? money(p.from) : `${money(p.from)} to ${money(p.to)}`))),
      RG.q.trim().length >= 3 && !RG.hits.length && !RG.sizes && el("small", { class: "sub" }, "Nothing on the website by that name.")),
    el("div", { class: "row" }, this.cn, this.cp, B("Add", () => this.custom(), "s")));
  this.right.replaceChildren(el("b", { class: "rgt" }, "This sale"),
    RG.lines.length ? el("div", { class: "rgls" }, RG.lines.map((l, i) => el("div", { class: "rgline" }, el("span", { class: "grow" }, l.name),
        el("span", { class: "qty" }, el("button", { type: "button", "aria-label": "One less", onclick: () => { if (--l.qty < 1) RG.lines.splice(i, 1); RG.said = null; this.update(); } }, "−"), el("b", {}, l.qty),
          el("button", { type: "button", "aria-label": "One more", onclick: () => { l.qty = Math.min(99, l.qty + 1); RG.said = null; this.update(); } }, "+")),
        el("input", { class: "in", type: "number", min: "0", step: "0.01", value: l.price.toFixed(2), "aria-label": "Price of " + l.name, style: "max-width:104px",
          onchange: e => { const v = Math.round(Number(e.target.value) * 100) / 100; if (v > 0) l.price = v; RG.said = null; this.update(); } }),
        el("i", {}, money(l.price * l.qty)))))
      : el("div", { class: "empty" }, "Tap a button or find an arrangement to start a sale."),
    RG.lines.length ? el("dl", { class: "kv rgtot" }, el("dt", {}, "Subtotal"), el("dd", {}, money(sub)), el("dt", {}, "Maryland tax (6%, Hana works out the exact figure)"), el("dd", {}, money(tax)),
      el("dt", {}, el("b", {}, "Total")), el("dd", {}, el("b", {}, money(sub + tax)))) : null,
    (RG.lines.length || RG.cust) ? this.custBox : null,
    el("div", { class: "acts" }, el("button", { class: "btn p rggo", type: "button", disabled: RG.busy || !RG.lines.length, onclick: () => regSend("pay"),
        title: "Puts the sale on Hana's register and sends the amount to the card reader, as if you pressed Pay in Hana." }, RG.busy ? "Working…" : `Pay ${money(sub + tax)} on the card reader`),
      !REG_FAR && B("Only put it on Hana's register", () => regSend("fill"), "q", { disabled: RG.busy || !RG.lines.length, title: "For cash, a split payment or anything else you finish in Hana yourself." }),
      B("Clear this sale", () => { RG.lines = []; RG.said = null; RG.cust = null; RG.custSaid = null; this.update(); }, "q", { disabled: RG.busy || !(RG.lines.length || RG.cust) })),
    RG.custSaid && !RG.busy && (RG.custSaid.ok ? el("small", { class: "sub" }, `${RG.custSaid.fresh ? "New customer saved" : "Saved to the customer's history"}: ${RG.custSaid.name || "customer"}.` + (RG.custSaid.tied ? "" : " The sale joins their history when it arrives from Hana, in a few minutes."))
      : el("div", { class: "rgbad" }, el("b", {}, "The customer was not saved"), el("span", {}, RG.custSaid.why + " The sale itself is not affected."))),
    REG_FAR && (RG.up ? el("small", { class: "sub" }, `Card sales only from this computer: Pay sends the sale to ${REG_PC}, which puts it on Hana and wakes the card reader. For cash, ring it up in Hana.`)
      : el("div", { class: "rgbad" }, el("b", {}, `${REG_PC[0].toUpperCase() + REG_PC.slice(1)} is not answering`), el("span", {}, "It must be switched on and signed in to Windows. Until then, ring walk-in sales up in Hana."),
          el("div", { class: "acts" }, B("Check again", () => regPresets().then(() => this.update()).catch(() => {}), "q")))),
    s && s.wait ? el("small", { class: "sub" }, s.wait)
      : s && s.action === "pay" && s.paid ? el("div", { class: "rgok" }, el("b", {}, `Paid${s.amount ? " $" + s.amount : ""}. Hana saved the sale.`),
          el("span", {}, s.said ? "Hana said: " + s.said.replace(/^ok: /, "") : "The register is ready for the next sale."))
      : s && s.action === "pay" ? el("div", { class: "rgbad" }, el("b", {}, "Not paid through this screen"), el("span", {}, s.why || "Something went wrong."),
          REG_FAR && !s.down && !s.wait && el("span", {}, `The Hana register window is on ${REG_PC}. Hana's own Orders list, on any computer, shows whether a sale was paid.`),
          !s.down && !s.wait && el("div", { class: "acts" }, !REG_FAR && B("Show the Hana register", () => regSend("show"), "q"),
            B("Clear Hana's register", async () => await ask("Clear the sale that is open on Hana's register? Only do this if the card was NOT charged and nobody is in the middle of paying.", "Clear it") && regSend("clear"), "d")))
      : s && s.ok && s.action === "fill" ? el("div", { class: "rgok" }, el("b", {}, `On Hana's register: ${s.total ? "$" + s.total : "sent"}` + (s.register ? ` · ${s.register}` : "")),
          el("span", {}, `Hana's figures: subtotal $${s.sub}, tax $${s.tax}. Press Pay in the Hana register window and take the card on the reader as usual.`),
          el("div", { class: "acts" }, B("Start the next sale", () => { RG.lines = []; RG.said = null; this.update(); }, "p"), B("Show the Hana register", () => regSend("show"), "q")))
      : s && s.ok ? el("small", { class: "sub" }, s.action === "clear" ? "Hana's register is empty again." : "The Hana register window is in front.")
      : s ? el("div", { class: "rgbad" }, el("b", {}, s.action === "clear" ? "Hana's register was not cleared" : "Not on Hana's register"), el("span", {}, s.why || "Something went wrong."),
          el("div", { class: "acts" }, !REG_FAR && B("Show the Hana register", () => regSend("show"), "q"),
            s.busy && B("Clear Hana's register", async () => await ask("Clear the sale that is open on Hana's register? Only do this if nobody is in the middle of paying.", "Clear it") && regSend("clear"), "d")))
      : null);
} };

// ------------------------------------------------------------------------------------------ Delivery Center
// (2026-12-04, the "BloomDesk UI and dispatch" brief.) One workspace instead of a long page: on a wide screen the
// delivery queue is on the left and scrolls by itself, the map fills the right, and "Drivers and routes" sits under
// the map. Counters are also filters; "Needs attention" shows only when something does; a row can be ticked and a
// whole selection handed to a driver as a ROUTE DRAFT (reviewed, then sent with one button: nothing is assigned by a
// tick or a drag alone). A pin and its row select each other. Narrow screens: Queue / Map / Drivers as tabs.
// Everything shown is what the database holds: no position, arrival time or courier price is made up; a missing one
// is said in words ("No time set", "Not on the map", "Last seen 1:29pm").
const DC_WIDE = matchMedia("(min-width:1100px)");
DC_WIDE.addEventListener("change", () => { if (home && route.view === "deliveries") { D.full = false; show(); } });
try { const s = JSON.parse(localStorage.getItem("loop_dc") || "{}"); if (s.mode === "list") D.mode = "list"; if (s.drv === false) D.drv = false; if (["urgent", "driver", "zip"].includes(s.sort)) D.sort = s.sort; } catch (e) { /* nothing kept */ }
const dcKeep = () => { try { localStorage.setItem("loop_dc", JSON.stringify({ mode: D.mode, drv: D.drv, sort: D.sort })); } catch (e) { /* private window */ } };
const dlvDate = () => D.day === "today" ? home.today : D.day === "tomorrow" ? addDays(home.today, 1) : D.day;
function dlvPick(v) {
  const t = home.today; D.day = !v || v === t ? "today" : v === addDays(t, 1) ? "tomorrow" : v;
  D.sel.clear(); D.f = ""; D.hot = ""; D.focus = ""; D.fit++; D.pane = "queue";
  if (isDate(D.day)) { D.got = ""; loadDlvDay(); }
  show();
}
// A picked day's finished deliveries are not in the 15-second feed: fetched for that one day, re-read with every refresh.
async function loadDlvDay() {
  const d = D.day; if (!isDate(d)) return;
  try { const r = await call("dash_orders", { p_q: { by: "due", from: d, to: d, limit: 200 } }), sig = JSON.stringify(r.rows); if (D.day !== d) return;
    if (D.got === d && D.sig === sig) return;
    D.rows = r.rows; D.got = d; D.sig = sig; }
  catch (e) { toast(e.message, true); }
  if (route.view === "deliveries" && !typing()) views.deliveries.update();
}
const noDriver = o => open_(o) && (!o.delivery || burqDead(o));
const ownDriver = o => o.delivery && o.delivery.provider === "own" && o.delivery.driver_id ? o.delivery.driver_id : null;
const firstName = o => (who(o) || ordNo(o.order)).split(" ")[0];
// Two separate answers per delivery: how far the flowers are (production) and where the delivery stands.
const prodState = o => o.status === "received" ? ["Not started", "p0"] : o.status === "preparing" ? ["Being made", "p1"] : ["Made", "p2"];
function dlvState(o) {
  const d = o.delivery;
  if (o.status === "delivered") return ["Delivered" + (o.delivered_at ? " " + fmtTime(o.delivered_at) : ""), "ok"];
  if (o.problem === "failed") return ["Could not deliver", "bad"];
  if (burqDead(o)) return ["Courier cancelled", "bad"];
  if (burqLive(o)) return ["Burq: " + ((d.status || "booked").replace(/_/g, " ")) + (d.eta && o.status === "out" ? ", about " + fmtTime(d.eta) : ""), "bq"];
  if (ownDriver(o)) return [(o.status === "out" ? "On route: " : "") + (d.driver || "Driver").split(" ")[0] + (d.stop ? ", stop " + d.stop : "") + (d.eta ? ", about " + fmtTime(d.eta) : ""), o.status === "out" ? "out" : "as"];
  return ["No driver yet", "no"];
}
// ---- Automation helpers (2026-12-04, the brief's last part). They only SUGGEST: nothing here assigns a driver, books
// a courier, moves a stop on a route or messages anybody. Every such step stays a button a person presses.
// "Seen" ticks on attention items, shared by every device (dash_seen). A seen item stays listed, quietly, until the
// thing itself is fixed: seen is not the same as solved.
const SEEN = { map: {}, at: 0, busy: false };
async function loadSeen() {
  if (SEEN.busy || Date.now() - SEEN.at < 60000) return;
  SEEN.busy = true;
  try { const before = JSON.stringify(SEEN.map); SEEN.map = await call("dash_seen", {}) || {}; SEEN.at = Date.now(); if (JSON.stringify(SEEN.map) !== before && !typing()) show(); }
  catch (e) { SEEN.at = Date.now(); }
  SEEN.busy = false;
}
const isSeen = keys => !!keys && keys.length > 0 && keys.every(k => SEEN.map[k]);
async function markSeen(keys, on) {
  try { SEEN.map = await call("dash_seen", on ? { p_add: keys } : { p_drop: keys }) || {}; SEEN.at = Date.now(); } catch (e) { toast(e.message, true); }
  show();
}
// A timed delivery for today that is still in the shop: the last moment it can leave and still arrive on time, by the
// app's own drive estimate from the shop straight to that door. It is never called late before its time has passed.
function leaveRisk(o) {
  if (o.fulfil !== "delivery" || o.due_date !== home.today || !["received", "preparing", "ready"].includes(o.status) || burqLive(o)) return null;
  const by = deadline(o), at = stopAt(o); if (!by || !at) return null;
  const mins = estLeg(SHOP_AT, at), leave = by - mins * 60000, now = Date.now(), unmade = o.status === "ready" ? "" : ", and it is not made yet";
  if (now < leave - 30 * 60000 || now > by + 2 * 3600000) return null;
  if (now > by) return { bad: true, key: "leave!:" + o.id, text: `was promised by ${hourName(by)} and is still in the shop${unmade}` };
  if (now > leave) return { bad: true, key: "leave!:" + o.id, text: `can no longer arrive by ${hourName(by)} (about ${mins} min drive) and is still in the shop${unmade}` };
  return { bad: !!unmade, key: "leave:" + o.id, text: `has to leave the shop by about ${fmtTime(new Date(leave).toISOString())} to arrive by ${hourName(by)}${unmade}` };
}
// A sympathy delivery for today or tomorrow with no time on it: the service has a time, so somebody should check.
const noTime = o => o.fulfil === "delivery" && open_(o) && o.tone === "quiet" && !(o.due_window || "").trim() && !!o.due_date && o.due_date >= home.today && o.due_date <= addDays(home.today, 1);
// "Tell the customer" on a will-be-late warning = the existing Running late step (its message waits a few minutes, Undo stops it).
const canTell = o => o.status === "out" && !o.problem && ["web", "phone"].includes(o.channel);
async function tellLate(o) {
  if (await ask(`Tell the buyer that ${label(o)} is running late?\n\nThe order is marked "Running late" and the buyer gets the running-late message a few minutes later (Undo stops it).`, "Yes, tell them")) act(o, "delayed");
}
// The tracking link, put in the Texts box for the buyer's number. Nothing is sent until Send is pressed there.
function textLink(o, phone) { X.draft = "Hi, this is Blooming Treasure. You can follow your order here: https://bloomingtreasure.com/t#" + o.token; openChat(phone); }

// ---- Suggested routes for a day (drafts only). Timed stops are placed first. Every stop goes where it adds the least
// driving; a driver who already has a long route is asked less (a quarter of his route's minutes is added to his
// price for the stop). A stop is never put where it, or a stop already there, would arrive after its time.
const byStop = (a, b) => ((a.delivery && a.delivery.stop) || 999) - ((b.delivery && b.delivery.stop) || 999);
const BACK = { back: true };      // inside a route that is being priced: "drive back to the shop and load the new stops"
function routeSum(xs, today, from, t0) {
  let cur = from || SHOP_AT, t = t0 || Date.now(), m = 0, mi = 0, late = false;
  for (const o of xs) { const a = o === BACK ? SHOP_AT : stopAt(o), leg = estLeg(cur, a); t += leg * 60000; m += leg + DWELL; if (a) mi += milesBetween(cur, a) * 1.35;
    const by = o === BACK ? null : deadline(o); if (today && by && t > by) late = true; t += DWELL * 60000; cur = a || cur; }
  return { m, mi, late, end: t };
}
// Where a driver's remaining route starts, and when: the shop, now. Or, when he is on the road, the door he is driving to,
// once he has been there. New stops are not in his car, so for him they can only come after a trip back to the shop.
function driverNow(id) {
  const outs = home.orders.filter(x => x.status === "out" && x.problem !== "failed" && ownDriver(x) === id);
  if (!outs.length) return { from: SHOP_AT, t0: Date.now(), out: null };
  const when = x => x.delivery.eta ? new Date(x.delivery.eta).getTime() : 0, out = outs.reduce((x, y) => when(y) > when(x) ? y : x);
  return { from: stopAt(out) || SHOP_AT, t0: Math.max(Date.now(), when(out)) + DWELL * 60000, out };
}
function suggestRoutes(cand, driverIds, cap, today) {
  const R = driverIds.map(id => { const st = driverNow(id), own = cand.filter(o => ownDriver(o) === id).sort(byStop);
    return { id, st, stops: st.out ? [...own, BACK] : own, lock: st.out ? own.length + 1 : 0, added: [] }; });
  const real = r => r.stops.filter(o => o !== BACK), sum = (r, xs) => routeSum(xs, today, r.st.from, r.st.t0);
  const far = o => stopAt(o) ? milesBetween(SHOP_AT, stopAt(o)) : 0, left = [];
  const free = cand.filter(noDriver).sort((a, b) => windowRank(a) - windowRank(b) || (deadline(a) || Infinity) - (deadline(b) || Infinity) || far(b) - far(a));
  for (const x of free) {
    if (!stopAt(x)) { left.push([x, "its address is not on the map"]); continue; }
    let best = null, room = 0;
    for (const r of R) {
      if (cap && real(r).length >= cap) continue;
      room++;
      const was = sum(r, r.added.length ? r.stops : real(r));
      for (let i = r.lock; i <= r.stops.length; i++) {         // every place in his route as it stands (its order is kept)
        const next = [...r.stops.slice(0, i), x, ...r.stops.slice(i)], now = sum(r, next);
        if (now.late) continue;                                // never make a timed stop late
        const cost = now.m - was.m + was.m * 0.25;
        if (!best || cost < best.cost) best = { r, next, cost };
      }
    }
    if (best) { best.r.stops = best.next; best.r.added.push(x.id); }
    else left.push([x, !room ? "every ticked driver already has the most stops you set" : routeSum([x], today).late ? `leaving now it cannot arrive by ${hourName(deadline(x))}, even as the only stop`
      : (room < R.length ? "the drivers with room cannot take it" : "it does not fit a route") + " without a timed stop arriving late"]);
  }
  return { routes: R.map(r => { const c = sum(r, r.added.length ? r.stops : real(r)); return { id: r.id, ids: real(r).map(o => o.id), added: r.added, m: c.m, miles: c.mi, road: !!r.st.out }; }), left };
}
// Open the route draft with exactly these stops in this order. Nothing is sent: the draft's green button does that.
function dcDraftExact(driverId, ids) {
  const p = D.plan; if (!home.drivers.some(d => d.id === driverId)) return;
  p.driver = driverId; p.day = D.day; p.legs = null; p.ids = ids.slice(); p.opt = false;
  D.pane = "draft"; D.tab = "queue"; D.sel.clear(); D.focus = driverId; D.fit++; show();
}
// Where a stop nobody has yet would fit best on a route that already exists: the fewest extra minutes, with no timed stop
// made late. A driver at the shop: any place in his route. A driver on the road: only after he is back at the shop.
function fitHint(o, cand) {
  if (!noDriver(o) || !canPlan(o) || !stopAt(o)) return null;
  const today = o.due_date === home.today || (!!o.due_date && o.due_date < home.today), at = stopAt(o); let best = null, any = false;
  for (const d of home.drivers) {
    const stops = cand.filter(x => ownDriver(x) === d.id && x.id !== o.id).sort(byStop), st = driverNow(d.id);
    if (!stops.length && !st.out) continue;
    any = true;
    if (st.out) {
      const c = routeSum([...stops, BACK, o], today, st.from, st.t0), leg = estLeg(SHOP_AT, at), add = 2 * leg + DWELL;
      if (!c.late && (!best || add < best.add)) best = { d, add, miles: 2 * milesBetween(SHOP_AT, at) * 1.35, ids: [...stops, o].map(x => x.id), road: true, back: c.end - (2 * DWELL + leg) * 60000 };
      continue;
    }
    const base = routeSum(stops, today);
    for (let i = 0; i <= stops.length; i++) {
      const xs = [...stops.slice(0, i), o, ...stops.slice(i)], c = routeSum(xs, today);
      if (c.late) continue;
      const add = Math.round(c.m - base.m);
      if (!best || add < best.add) best = { d, add, miles: Math.max(0, c.mi - base.mi), ids: xs.map(x => x.id), after: i ? stops[i - 1] : null };
    }
  }
  if (!any) return null;
  if (!best) return { text: "Does not fit a driver's route without a timed stop arriving late." };
  const first = best.d.name.split(" ")[0], ok = today ? ", every timed stop still on time" : "";
  best.where = best.road ? "after he is back at the shop" : best.after ? "after " + (who(best.after) || ordNo(best.after.order)).split(" ")[0] : "as the first stop";
  best.text = best.road
    ? (best.add > 25 ? `${first} is on the road, and once he is back at the shop it is a trip of about ${best.add} min. A courier may be the better choice.`
      : `${first} is on the road. Once he is back at the shop (about ${fmtTime(new Date(best.back).toISOString())}) it adds about ${best.add} min${ok} (estimated).`)
    : (best.add > 25 ? `Far from every route: the nearest fit adds about ${best.add} min to ${first}'s. A courier may be the better choice.`
      : `Fits ${first}'s route ${best.where}: about +${best.add} min${ok} (estimated).`);
  return best;
}
function suggestBox(cand) {
  let keep = {}; try { keep = JSON.parse(localStorage.getItem("loop_sug")) || {}; } catch (e) { /* first time */ }
  const today = D.day === "today", free = cand.filter(noDriver), byId = new Map(cand.map(o => [o.id, o]));
  const ticks = home.drivers.map(d => [d, el("input", { type: "checkbox", checked: !(keep.off || []).includes(d.id) })]);
  const max = el("input", { class: "in", type: "number", min: 1, max: 40, inputmode: "numeric", placeholder: "No limit", value: keep.max || "", style: "width:120px", "aria-label": "Most stops per driver" });
  const out = el("div", { class: "sugout", "aria-live": "polite" });
  const when = o => deadline(o) ? "by " + hourName(deadline(o)) : (o.due_window || "").trim() || "no time set";
  const run = () => {
    const ids = ticks.filter(t => t[1].checked).map(t => t[0].id), cap = Math.max(0, Math.min(40, parseInt(max.value, 10) || 0));
    if (!ids.length) return toast("Tick at least one driver", true);
    try { localStorage.setItem("loop_sug", JSON.stringify({ off: ticks.filter(t => !t[1].checked).map(t => t[0].id), max: cap || "" })); } catch (e) { /* private window */ }
    const r = suggestRoutes(cand, ids, cap, today); D.sug = { day: D.day, routes: r.routes, left: r.left.map(([o, why]) => [o.id, why]) };
    const nm = id => home.drivers.find(d => d.id === id).name.split(" ")[0];
    out.replaceChildren(...r.routes.map(x => el("div", { class: "sugr" },
        el("div", { class: "row" }, el("i", { class: "sug-dot", style: "background:" + driverColor(x.id) }), el("b", { class: "grow" }, `${nm(x.id)}: ${x.ids.length} stop${x.ids.length === 1 ? "" : "s"}` + (x.added.length ? ` (${x.added.length} new)` : "")),
          x.added.length ? B("Open as draft", () => { m.remove(); dcDraftExact(x.id, x.ids); }, "s p") : el("small", { class: "sub" }, "nothing new for him")),
        x.ids.length ? el("small", { class: "sub" }, `about ${Math.round(x.m)} minutes and ${x.miles < 10 ? x.miles.toFixed(1) : Math.round(x.miles)} miles of driving (estimated; the draft checks the road times)`
          + (x.road && x.added.length ? `. ${nm(x.id)} is on the road: the new stops are counted after a trip back to the shop` : "")) : null,
        x.ids.length ? el("ol", {}, x.ids.map(id => { const o = byId.get(id); return el("li", {}, who(o) || ordNo(o.order), el("small", {}, " · " + [when(o), o.city, x.added.includes(id) ? "new" : "already his"].filter(Boolean).join(" · "))); })) : null)),
      r.left.length ? el("div", { class: "sugr left" }, el("b", {}, `${r.left.length} left without a driver`), el("ul", {}, r.left.map(([o, why]) => el("li", {}, (who(o) || ordNo(o.order)) + ": " + why))),
        el("small", { class: "sub" }, "For these, a courier or a later run may be the answer.")) : null,
      el("small", { class: "sub" }, "These are drafts. Nothing is assigned until you open a draft and press its green Send button. Each driver is sent separately."));
    if (route.view === "deliveries") views.deliveries.update();
  };
  const m = modal("Suggest routes", el("p", { class: "sub", style: "margin:0" }, `${free.length} deliver${free.length === 1 ? "y has" : "ies have"} no driver. Tick who is driving. Timed stops are placed first; every stop goes where it adds the least driving, and a driver who already has a long route is asked less.`
      + (today ? "" : " For a day that is not today the times cannot be checked yet.")),
    el("div", { class: "sugd" }, ticks.map(([d, c]) => el("label", { class: "check" }, c, el("span", {}, d.name)))),
    el("label", { class: "f" }, "Most stops per driver (optional)", max),
    el("div", { class: "acts" }, B("Suggest", run, "p"), B("Close", () => m.remove(), "q")), out);
  m.classList.add("wide");
}

// ---- Own driver or courier (the order's Delivery box). The own-driver side is an ESTIMATE from straight-line distance;
// dollars appear only once the owner has typed in his cost per mile and per hour (dash_cost, owner only), and Burq's
// side is only ever a real price that Burq gave. "Burq price only" asks for prices and books nothing.
const COST = { v: null, asked: false };
function loadCost() {
  if (!isOwner() || COST.asked) return;
  COST.asked = true;
  call("dash_cost", {}).then(v => { COST.v = v || {}; if (route.order) drawer(); }).catch(() => {});
}
function costBox() {
  const c = COST.v || {}, num = (v, ph) => el("input", { class: "in", type: "number", inputmode: "decimal", min: 0, step: "0.01", placeholder: ph, value: v == null ? "" : v });
  const mile = num(c.mile, "For example 0.70"), hour = num(c.hour, "For example 18");
  const save = async set => { try { COST.v = await call("dash_cost", { p_set: set }) || {}; m.remove(); toast("Saved"); if (route.order) drawer(); } catch (e) { toast(e.message, true); } };
  const m = modal("Your delivery cost", el("p", { class: "sub", style: "margin:0" }, "Used only to compare your own driver with a courier price. Only owners see these numbers. Leave one empty if you do not want it counted."),
    el("label", { class: "f" }, "Cost per mile ($): gas and wear", mile), el("label", { class: "f" }, "Cost per hour ($): the driver's time", hour),
    el("div", { class: "acts" }, B("Save", () => save({ mile: mile.value, hour: hour.value }), "p"), (c.mile != null || c.hour != null) && B("Remove the numbers", () => save({}), "q"), B("Cancel", () => m.remove(), "q")));
}
async function burqPrice(o) {
  if (busy) return;
  busy = true; show();
  try { await call("dash_burq_price", { p_order: o.id }); toast("Asking Burq for prices. Nothing is booked."); await Promise.all([refresh(), route.order && loadDetail()]); }
  catch (e) { toast(e.message, true); }
  finally { busy = false; show(); }
}
function ownVsBurq(o) {
  if (!canPlan(o) || !stopAt(o)) return null;
  loadCost();
  const at = stopAt(o), cand = home.orders.filter(x => canPlan(x) && (x.due_date || "") === (o.due_date || "")), fit = noDriver(o) ? fitHint(o, cand) : null, onRoute = fit && fit.ids;
  const mins = onRoute ? fit.add : 2 * estLeg(SHOP_AT, at) + DWELL, miles = onRoute ? fit.miles : 2 * milesBetween(SHOP_AT, at) * 1.35, mi = miles < 10 ? miles.toFixed(1) : String(Math.round(miles));
  const how = onRoute ? `On ${fit.d.name.split(" ")[0]}'s route (${fit.where}): about ${mins} more minutes and ${mi} more miles`
    : ownDriver(o) ? `A trip just for this stop would be about ${Math.round(mins)} minutes and ${mi} miles there and back` : `A trip just for this stop: about ${Math.round(mins)} minutes and ${mi} miles there and back`;
  const c = isOwner() ? COST.v : null, own = c && (c.mile != null || c.hour != null) ? miles * (Number(c.mile) || 0) + mins / 60 * (Number(c.hour) || 0) : null;
  const b = o.burq, q = b && b.state === "quoted" && b.quote, top = q ? (q.options && q.options[0]) || q : null, fee = top && isFinite(Number(top.fee)) ? Number(top.fee) : null;
  const waiting = b && ["quote_wanted", "quoted", "book_wanted"].includes(b.state);
  return el("div", { class: "ovb" }, el("b", {}, "Own driver or courier?"),
    el("small", {}, how + (own != null ? `: about ${money(own)} at your numbers` : "") + ". Estimated from straight-line distance."),
    el("small", {}, fee != null ? `Burq: ${money(fee)}${top.provider ? " (" + top.provider + ")" : ""}${b.test ? ", a TEST price" : ""}.` : b && b.state === "quote_wanted" ? "Burq: asking for prices…" : "Burq: no price yet."),
    own != null && fee != null && Math.abs(own - fee) >= 0.5 ? el("small", { class: "ovb-v" }, own > fee ? `By these numbers Burq costs about ${money(own - fee)} less.` : `By these numbers your own driver costs about ${money(fee - own)} less.`) : null,
    mins > 25 ? el("small", { class: "sub" }, (onRoute ? "It is far from every route" : "It is a long trip for one stop") + ", so a courier may be the better choice. A timed or fragile delivery is still your call.") : null,
    el("div", { class: "acts" }, !waiting && B("Burq price only", () => burqPrice(o), "s q", { title: "Asks Burq what it would cost. Nothing is booked, whatever the price." }),
      isOwner() && B(own != null ? "Change your cost numbers" : "Add your cost per mile and hour", costBox, "s q", { title: "Two numbers, so the two ways can be compared in dollars. Only owners see them." })));
}

// What needs somebody's attention on this day, most serious first. [key, words, orders, serious]
function dlvAttention(xs) {
  const t = home.today, live = xs.filter(open_);
  return [
    ["failed", "could not be delivered", live.filter(o => o.problem === "failed"), true],
    ["late", "running late", live.filter(o => o.problem === "delayed" || lateFor(o)), true],
    ["leave", "must leave soon to be on time", live.filter(leaveRisk), live.some(o => (leaveRisk(o) || {}).bad)],
    ["courier", "courier cancelled", live.filter(burqDead), true],
    ["stuck", `not out yet, and it is past ${LATE_HOUR - 12}pm`, live.filter(notOut), true],
    ["overdue", "left over from an earlier day", live.filter(o => o.due_date && o.due_date < t), true],
    ["price", "Burq price waiting for your OK", live.filter(o => o.burq && o.burq.state === "quoted"), false],
    ["wrote", "driver wrote", xs.filter(o => o.chat && o.chat.drv > 0), false],
    ["waiting", "made and waiting for a driver", live.filter(o => o.status === "ready" && noDriver(o)), false],
    ["notime", "sympathy with no time set", live.filter(noTime), false],
    ["nomap", "not on the map", live.filter(o => !stopAt(o)), false]].filter(a => a[2].length);
}
// Hand some deliveries to a driver as a draft: his route as it stands, with the new stops added behind it in a
// sensible order. Nothing changes for the driver until "Send route" is pressed in the draft.
function dcDraft(driverId, add) {
  const p = D.plan, cand = views.deliveries.cand || [], byId = new Map(cand.map(o => [o.id, o]));
  if (!home.drivers.some(d => d.id === driverId)) return;
  p.driver = driverId; p.day = D.day; p.legs = null;
  const has = cand.filter(o => ownDriver(o) === driverId).sort((a, b) => (a.delivery.stop || 999) - (b.delivery.stop || 999)).map(o => o.id);
  const extra = (add || []).filter(id => byId.has(id) && !has.includes(id));
  if (!add) p.ids = null;      // no selection: the planner starts from his route, or proposes one
  else { p.ids = [...has, ...bestRoute(extra.map(id => byId.get(id))).map(o => o.id)]; p.opt = !has.length; }
  D.pane = "draft"; D.tab = "queue"; D.sel.clear(); D.focus = driverId; D.fit++; show();
}
function dcCloseDraft() { D.plan.driver = ""; D.plan.ids = null; D.plan.legs = null; D.pane = "queue"; D.focus = ""; D.fit++; show(); }

// ------------------------------------------------------------------------------------------ invoices (2026-12-24)
// Owner: "an Invoice generator tab ... custom invoices either cash or online ... a beautifully designed template ...
// send that invoice to someone so they can pay using the link ... send it to a number or select a user from the texts".
// An invoice is its own record, NOT an order: nothing lands on the board and nobody is messaged because of it.
//   ONLINE    = the shop PC makes a Shopify pay link (the card is typed on Shopify's page, never here); paid there =
//               paid here, by itself.           IN PERSON = cash / card reader / Zelle / check: somebody marks it paid.
// The page itself is drawn by invoice_doc.js (shared with the customer's page, /pages/invoice#<link>).
const IV = { rows: null, sums: null, q: "", show: "all", mode: "list", cur: null, f: null, edit: null, timer: 0, busy: false, sugg: -1 };
const INV_SITE = "https://bloomingtreasure.com/pages/invoice#";
// (066) The order a paid invoice puts on the board: pickup or delivery, the day, the address. kind "" = not chosen yet,
// "none" = only a bill. lat / lng come from a picked Google address and count only while that address is unchanged (pin).
const ORD_TIMES = ["", "Morning", "Afternoon", "Before 12 PM", "Before 3 PM", "After 3 PM"];
const ordBlank = () => ({ kind: "", day: "", win: "", to_name: "", to_phone: "", street: "", apt: "", city: "", state: "MD", zip: "", card: "", instr: "", lat: null, lng: null, pin: "", tell: true });
const ordPin = o => [o.street, o.city, o.zip].map(v => String(v || "").trim().toLowerCase()).join("|");
const ordFrom = saved => { const o = { ...ordBlank(), ...(saved || { kind: "none" }) }; o.to_phone = o.to_phone ? phoneNice(o.to_phone) : ""; o.pin = o.lat != null ? ordPin(o) : "";
  // (067) a saved pickup / delivery keeps its own answer (an invoice saved before the tick existed stays quiet); a new choice starts ticked
  o.tell = saved && (saved.kind === "pickup" || saved.kind === "delivery") ? saved.tell === true : true; return o; };
function ordWrong(o, must) {            // "" or what is missing; must = it has to be an order (a paid invoice going on the board)
  if (!o.kind) return must ? "Choose pickup or delivery" : "Choose what goes on the board when it is paid: pickup, delivery, or not an order";
  if (o.kind === "none") return must ? "Choose pickup or delivery" : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.day)) return "Add the day the order is needed";
  if (o.to_phone.trim() && !usPhone(o.to_phone)) return "The phone number for the order needs 10 digits";
  if (o.kind === "delivery") {
    if (o.street.trim().length < 3) return "Add the street address for the delivery";
    if (!o.city.trim()) return "Add the city for the delivery";
    if (!/^[A-Za-z]{2}$/.test(o.state.trim())) return "The state is two letters, like MD";
    if (!/^\d{5}$/.test(o.zip.trim())) return "The ZIP is five digits";
  }
  return "";
}
const ordClean = o => !o.kind || o.kind === "none" ? { kind: "none" }
  : { kind: o.kind, day: o.day, win: o.win.trim(), to_name: o.to_name.trim(), to_phone: o.to_phone.trim() ? usPhone(o.to_phone) : "", card: o.card.trim(), instr: o.instr.trim(), tell: o.tell !== false,
      ...(o.kind === "delivery" ? { street: o.street.trim(), apt: o.apt.trim(), city: o.city.trim(), state: o.state.trim().toUpperCase(), zip: o.zip.trim(),
        ...(o.lat != null && o.pin === ordPin(o) ? { lat: o.lat, lng: o.lng } : {}) } : {}) };
const ordSay = d => `${d.kind === "pickup" ? "Pickup" : "Delivery"}, ${dayLabel(d.day)}${d.win ? " \u00b7 " + d.win : ""}`;
// Google's address list under a street box (the database asks Google itself: loop/sql/031). It returns the box's
// "typed" handler; onPick gets {street, city, state, zip, lat, lng}. Typing by hand always works without it.
function addrHelp(input, sugg, onPick) {
  let timer = 0, seq = 0, sess = "", off = false, picked = "";
  const session = () => sess || (sess = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(16).slice(2)).slice(0, 36));
  const choose = async p => {
    const my = ++seq; sugg.hidden = true; picked = p.main; onPick({ street: p.main });
    try {
      const a = await rpc("dash_addr_pick", { p_place: p.id, p_session: session() }); sess = "";
      if (my !== seq || !a || a.off || a.error || !(a.street || a.name || a.city)) return;
      picked = a.street || a.name || p.main;
      onPick({ street: picked, city: a.city, state: a.state, zip: a.zip, lat: a.lat, lng: a.lng });
    } catch (e) { /* the address can always be typed by hand */ }
  };
  return () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (off || q.length < 4 || q === picked) { sugg.hidden = true; return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const a = await rpc("dash_addr_suggest", { p_q: q, p_session: session() });
        if (!a || my !== seq) return;
        if (a.off) { off = true; return; }
        if (!(a.list || []).length || document.activeElement !== input) { sugg.hidden = true; return; }
        sugg.replaceChildren(...a.list.map(p => el("button", { type: "button", class: "sopt", role: "option", onpointerdown: e => e.preventDefault(), onclick: () => choose(p) },
          el("span", { class: "grow" }, el("span", { class: "amain" }, p.main), el("small", { class: "sub" }, p.rest)))), el("small", { class: "sub gattr" }, "powered by Google"));
        sugg.hidden = false;
      } catch (e) { /* typed by hand */ }
    }, 200);
  };
}
// The boxes of the order part: in the invoice form, and in "Put it on the board" for a paid invoice (must = no "Not an order").
function ordFields(o, redraw, who, must) {
  const inp = (key, attrs) => el("input", { class: "in", autocomplete: "off", value: o[key], oninput: e => { o[key] = e.target.value; }, ...attrs });
  const lab = (text, node, cls = "") => el("label", { class: "ivf " + cls }, el("span", {}, text), node);
  const btn = (k, t, sub) => el("button", { type: "button", class: "ivpay" + (o.kind === k ? " on" : ""), "aria-pressed": String(o.kind === k), "data-ord": k, onclick: () => { o.kind = k; redraw(); } }, el("b", {}, t), el("small", {}, sub));
  const out = [el("div", { class: "ivpays ivord" + (must ? " two" : "") }, btn("pickup", "Pickup", "They collect it at the shop."), btn("delivery", "Delivery", "We bring it to an address."),
    !must && btn("none", "Not an order", "Only a bill. Nothing goes on the board."))];
  if (o.kind !== "pickup" && o.kind !== "delivery") return out;
  const times = [...new Set([...ORD_TIMES, o.win])];
  out.push(el("div", { class: "ivtwo" }, lab(o.kind === "pickup" ? "Pickup day" : "Delivery day", inp("day", { type: "date", id: "iv-oday" })),
    lab("Time", select(times.map(t => [t, t || "Any time"]), o.win, v => { o.win = v; }, "Time for the order"))));
  if (o.kind === "delivery") {
    const sugg = el("div", { class: "sugg", role: "listbox", "aria-label": "Addresses" }), ins = {}; sugg.hidden = true;
    ins.street = inp("street", { placeholder: "Start typing the address", maxlength: 120, id: "iv-ostreet", "aria-label": "Street address" });
    ins.street.addEventListener("input", addrHelp(ins.street, sugg, a => {
      for (const k of ["street", "city", "state", "zip"]) if (a[k]) { o[k] = a[k]; if (ins[k]) ins[k].value = a[k]; }
      if (a.lat != null && a.lng != null) { o.lat = a.lat; o.lng = a.lng; o.pin = ordPin(o); } }));
    out.push(el("div", { class: "ivtwo" }, lab(`Who it goes to (empty = ${who || "the customer"})`, inp("to_name", { maxlength: 80, id: "iv-oname" })), lab("Their phone (optional)", inp("to_phone", { type: "tel", inputmode: "tel" }))),
      el("div", { class: "ivf" }, el("span", {}, "Street address"), el("div", { class: "edw" }, ins.street, sugg)),
      el("div", { class: "ivtwo ivaddr" }, lab("Apt / unit / room", ins.apt = inp("apt", { maxlength: 40 })), lab("City", ins.city = inp("city", { maxlength: 60, id: "iv-ocity" })),
        lab("State", ins.state = inp("state", { maxlength: 2 })), lab("ZIP", ins.zip = inp("zip", { inputmode: "numeric", maxlength: 5, id: "iv-ozip" }))));
  }
  const card = el("textarea", { class: "in", rows: 2, maxlength: 600, placeholder: "What the card should say (optional)", "aria-label": "Card message", oninput: e => { o.card = e.target.value; } }); card.value = o.card;
  out.push(lab("Card message", card), lab(o.kind === "delivery" ? "Delivery instructions (optional)" : "Notes for the shop (optional)", inp("instr", { maxlength: 300 })));
  // (067, owner 2026-12-25: "Yes, send updates") the buyer of this order is messaged like the buyer of a phone order
  const tell = el("input", { type: "checkbox", id: "iv-otell", onchange: e => { o.tell = e.target.checked; } }); tell.checked = o.tell !== false;
  out.push(el("label", { for: "iv-otell", class: "ivok ivtell" }, tell, el("span", {}, "Send them the usual order updates. They are OK with texts about this order.")),
    el("small", { class: "sub ivtellsub" }, (must ? "In a few minutes" : "A few minutes after it is paid") + " they get a confirmation with the amount paid and a link to follow the order, then "
      + (o.kind === "pickup" ? "ready to collect" : "delivered") + ", and the review invitation the next day. By text to the invoice's mobile, or by email if it has none. Untick it if they do not want messages."));
  return out;
}
const blankInvoice = () => ({ to_name: "", company: "", phone: "", email: "", title: "", date: shopToday(), due: "", items: [{ name: "", note: "", qty: 1, price: "" }],
  fee: "", fee_name: "Delivery", discount: "", tax: true, notes: "", pay: "online", ord: ordBlank() });
const invNo = n => String(n || "").replace(/^INV-/, "#");
const invLink = inv => INV_SITE + inv.token;
const invFirst = name => String(name || "").trim().split(/\s+/)[0] || "";
const two = n => (Math.round(n * 100) / 100).toFixed(2);
// The same sums the database makes: 6% Maryland tax on the lines after the discount; delivery / service is not taxed.
function invTotals(f) {
  const sub = f.items.reduce((a, i) => a + Math.round(num(i.price) * Math.max(1, parseInt(i.qty) || 1) * 100) / 100, 0), off = Math.min(sub, num(f.discount)), fee = num(f.fee);
  const tax = f.tax ? Math.round((sub - off) * 6) / 100 : 0;
  return { subtotal: two(sub), discount: two(off), fee: two(fee), tax: two(tax), total: two(sub - off + tax + fee) };
}
// what invoice_doc.js draws: from a saved invoice, or from the form while it is being typed
const invView = inv => ({ number: inv.number, state: inv.state, pay: inv.pay, date: inv.form.date, due: inv.form.due, title: inv.form.title, to_name: inv.form.to_name, company: inv.form.company,
  items: inv.form.items, fee_name: inv.form.fee_name, tax_on: inv.form.tax, notes: inv.form.notes, totals: inv.totals, pay_url: inv.pay_url, link_state: inv.link_state, paid: inv.paid });
const invDraft = (f, number) => ({ number: number || "INV-…", state: "open", pay: f.pay, date: f.date, due: f.due, title: f.title.trim(), to_name: f.to_name.trim() || "Customer name", company: f.company.trim(),
  items: f.items.filter(i => i.name.trim() || num(i.price)).map(i => ({ name: i.name.trim() || "Item", note: i.note.trim(), qty: Math.max(1, parseInt(i.qty) || 1), price: two(num(i.price)) })),
  fee_name: f.fee_name.trim() || "Delivery", tax_on: f.tax, notes: f.notes.trim(), totals: invTotals(f), pay_url: null, link_state: "", paid: null });
const invState = r => r.state === "paid" ? ["Paid", "ok"] : r.state === "void" ? ["Cancelled", "off"] : r.due && r.due < shopToday() ? ["Past due", "bad"] : ["Waiting", "warn"];
const invInApp = /BTOrdersApp/.test(navigator.userAgent);

async function loadInvoices() {
  try { const r = await call("dash_invoices", { p_q: IV.q }); IV.rows = r.rows || []; IV.sums = r; } catch (e) { IV.rows = IV.rows || []; toast(e.message, true); }
  if (route.view === "invoices" && IV.mode === "list") views.invoices.update();
}
// One invoice, looked at again by itself while something is still on its way: the pay link being made (every 3 s),
// or a ready link waiting for the customer to pay (every 15 s).
async function loadInvoice(id, quiet) {
  clearTimeout(IV.timer);
  try { const r = await call("dash_invoice", { p_id: id }); if (!r) throw new Error("That invoice is not here any more."); invShow(r, quiet); }
  catch (e) { if (!quiet) { toast(e.message, true); invList(); } }
}
function invShow(inv, quiet) {
  if (IV.mode !== "doc" && quiet) return;                      // the person went elsewhere meanwhile
  const same = IV.cur && IV.cur.id === inv.id && JSON.stringify(IV.cur) === JSON.stringify(inv);
  IV.cur = inv; IV.mode = "doc";
  if (IV.rows) { const i = IV.rows.findIndex(r => r.id === inv.id); if (i >= 0) IV.rows[i] = { ...IV.rows[i], state: inv.state, total: inv.total, link_state: inv.link_state, paid: inv.paid, sent_n: inv.sent_n }; }
  if (route.view === "invoices" && !same) views.invoices.update();
  clearTimeout(IV.timer);
  const wait = inv.state !== "open" || inv.pay !== "online" ? (inv.link_state === "drop" || inv.link_state === "working" ? 4000 : 0) : ["wanted", "working"].includes(inv.link_state) ? 3000 : inv.link_state === "ready" ? 15000 : 0;
  if (wait) IV.timer = setTimeout(() => { if (route.view === "invoices" && IV.mode === "doc" && IV.cur && IV.cur.id === inv.id && !document.hidden) loadInvoice(inv.id, true); else if (IV.cur && IV.cur.id === inv.id && IV.mode === "doc") invShow(IV.cur, true); }, wait);
}
function invList() { clearTimeout(IV.timer); IV.mode = "list"; IV.cur = null; IV.f = null; IV.edit = null; if (route.view === "invoices") { views.invoices.update(); scrollTo(0, 0); } loadInvoices(); }
// ---- (068, owner 2026-12-25) fill a new invoice from a screenshot: the shop PC has Claude read the pictures into the
// form's fields; the form then lists what is still missing. Nothing is saved until a person presses Save invoice.
function invNeeds(f) {                 // what Save would still refuse, as plain words
  const n = [], items = f.items.filter(i => i.name.trim() || num(i.price));
  if (!f.to_name.trim()) n.push("Who the invoice is for");
  if (!items.length) n.push("At least one line: what they are buying, and its price");
  for (const i of items) {
    if (!i.name.trim()) n.push("A name for the line priced " + money(num(i.price)));
    else if (String(i.price).trim() === "") n.push(`The price of \u201c${i.name.trim()}\u201d`);
  }
  if (f.phone.trim() && !usPhone(f.phone)) n.push("The mobile number needs 10 digits");
  const ow = ordWrong(f.ord); if (ow) n.push(ow);
  return n;
}
function invNeedBox(node, f) {
  const s = IV.shot; node.hidden = !s; if (!s) return;
  const need = invNeeds(f), nice = !f.phone.trim() && !f.email.trim() ? ["A mobile number or an email, so the invoice can be sent to them"] : [];
  const list = (title, xs, cls) => xs.length ? el("div", { class: "ivneedsec " + cls }, el("b", {}, title), el("ul", {}, xs.map(x => el("li", {}, x)))) : null;
  node.className = "ivneed" + (need.length ? " open" : " ok");
  node.replaceChildren(el("div", { class: "row" }, el("b", { class: "grow" }, "Filled in from your screenshot. Check it before you save."), B("Hide", () => { IV.shot = null; node.hidden = true; }, "s q")),
    list("Still needed:", need, "need"), list("Good to have:", nice, "nice"), list("Please check:", s.unsure || [], "chk"),
    !need.length ? el("small", { class: "sub" }, "Nothing is missing. Check the details against your screenshot, then save.") : null);
}
function invFill(r) {                  // the reader's answer -> the form; only what it found, the rest stays as typed
  const f = IV.f, o = f.ord, unsure = [...(r.unsure || [])], set = (k, v) => { if (v) f[k] = v; };
  set("to_name", r.to_name); set("company", r.company); set("email", r.email); set("title", r.title); set("notes", r.notes);
  if (r.phone && usPhone(r.phone)) f.phone = phoneNice(usPhone(r.phone));
  if (r.items && r.items.length) f.items = r.items.map(i => ({ name: i.name || "", note: i.note || "", qty: Math.max(1, parseInt(i.qty) || 1), price: i.price || "" }));
  set("fee", r.fee); if (r.fee && r.fee_name) f.fee_name = r.fee_name; set("discount", r.discount); if (r.tax === "no") f.tax = false;
  if (r.pay === "online" || r.pay === "person") f.pay = r.pay;
  if (r.kind === "pickup" || r.kind === "delivery") o.kind = r.kind;
  if (r.day && r.day < shopToday()) unsure.push(`The day in the screenshot (${dayLabel(r.day)}) has already passed, so the day was left empty.`);
  else if (r.day) o.day = r.day;
  if (r.win) o.win = r.win;
  if (r.recipient) o.to_name = r.recipient;
  if (r.to_phone && usPhone(r.to_phone)) o.to_phone = phoneNice(usPhone(r.to_phone));
  for (const k of ["street", "apt", "city", "state", "zip"]) if (r[k]) o[k] = r[k];
  if (r.street) { o.lat = null; o.lng = null; o.pin = ""; }        // a typed address has no map pin until it is picked from Google's list
  if (r.card) o.card = r.card; if (r.instr) o.instr = r.instr;
  IV.shot = { unsure, at: Date.now() };
}
function invShotBox() {
  const pics = [], strip = el("div", { class: "ivshots" }), hint = el("small", { class: "sub bad", id: "iv-shothint" });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const b64 = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => bad(new Error("Could not read that picture")); r.readAsDataURL(blob); });
  const note = el("textarea", { class: "in", rows: 3, maxlength: 2000, id: "iv-shotnote", "aria-label": "Anything to add", placeholder: "Anything to add? For example: pickup Saturday at 2, pays cash (optional)" });
  const draw = () => strip.replaceChildren(...pics.map((p, i) => el("div", { class: "ivshot" }, el("img", { src: p.url, alt: "Picture " + (i + 1) }),
    B("Remove", () => { URL.revokeObjectURL(p.url); pics.splice(i, 1); draw(); }, "s q", { "aria-label": "Remove picture " + (i + 1) }))));
  const add = async files => {
    hint.className = "sub bad"; hint.textContent = "";
    for (const file of files) {
      if (!/^image\//.test(file.type || "")) { hint.textContent = "Only pictures can be read: a screenshot or a photo."; continue; }
      if (pics.length >= 4) { hint.textContent = "Four pictures at most."; break; }
      try { const blob = await shrink(file, 1600, 0.85); pics.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { hint.textContent = e.message; }
    }
    draw();
  };
  const input = el("input", { type: "file", accept: "image/*", multiple: true, hidden: true, id: "iv-shotfile", onchange: e => { add([...e.target.files]); e.target.value = ""; } });
  const onPaste = e => {                // Ctrl+V of a screenshot, while this box is open
    if (!m.isConnected) return document.removeEventListener("paste", onPaste);
    const fs = [...((e.clipboardData || {}).files || [])].filter(x => /^image\//.test(x.type || ""));
    if (fs.length) { e.preventDefault(); add(fs); }
  };
  const go = B("Read it", async () => {
    if (!pics.length && note.value.trim().length < 10) { hint.className = "sub bad"; hint.textContent = "Add a screenshot, or type the details."; return; }
    go.disabled = true; hint.className = "sub"; hint.textContent = "Reading it\u2026 this takes about 15 seconds.";
    try {
      const { id } = await call("dash_invoice_read", { p_images: await Promise.all(pics.map(p => b64(p.blob))), p_note: note.value.trim() });
      const t0 = Date.now(); let r;
      for (;;) {
        await wait(1300); if (!m.isConnected) return;
        r = await call("dash_invoice_read_get", { p_id: id });
        if (r.state === "done" || r.state === "failed") break;
        if (Date.now() - t0 > 120000) throw new Error("It is taking too long. Try again, or type the invoice in.");
      }
      if (r.state === "failed" || !r.result) throw new Error(r.error || "It could not be read. Try again, or type the invoice in.");
      if (!IV.f || IV.mode !== "form") return m.remove();
      invFill(r.result); pics.forEach(p => URL.revokeObjectURL(p.url)); m.remove(); views.invoices.update(); scrollTo(0, 0);
      toast("Filled in from your screenshot. Check it, then save.");
    } catch (e) { go.disabled = false; hint.className = "sub bad"; hint.textContent = e.message; }
  }, "p", { id: "iv-shotgo" });
  const m = modal("Fill the invoice from a screenshot",
    el("p", { class: "sub", style: "margin:0" }, "Add a screenshot or a photo of the order details: a text conversation, a Hana screen, an email, a handwritten note. Up to four. On a PC you can also paste one with Ctrl+V."),
    el("div", { class: "acts" }, B("Add a screenshot or photo", () => input.click(), "s", { id: "iv-shotadd" }), input), strip, note, hint,
    el("small", { class: "sub" }, "The pictures are read by Claude, an AI service, from the shop PC, and are not kept. Nothing is saved until you press Save invoice."),
    el("div", { class: "acts" }, go, B("No, go back", () => m.remove(), "q")));
  document.addEventListener("paste", onPaste);
}
function invNew(from) { IV.shot = null; IV.f = from ? JSON.parse(JSON.stringify({ ...blankInvoice(), ...from.form, pay: from.pay, phone: from.form.phone ? phoneNice(from.form.phone) : "", ord: ordFrom(from.form.ord) })) : blankInvoice(); IV.edit = from ? from.id : null; IV.mode = "form"; clearTimeout(IV.timer); views.invoices.update(); scrollTo(0, 0); }
async function invDo(action, arg, okText) {
  if (IV.busy || !IV.cur) return;
  IV.busy = true;
  try { const r = await call("dash_invoice_do", { p_id: IV.cur.id, p_action: action, p_arg: arg || {} }); if (okText) toast(okText); invShow(r); return r; }
  catch (e) { toast(e.message, true); } finally { IV.busy = false; }
}
async function invSave() {
  if (IV.busy) return;
  const f = IV.f, items = f.items.filter(i => i.name.trim() || num(i.price));
  if (!f.to_name.trim()) return toast("Add who the invoice is for", true);
  if (!items.length || items.some(i => !i.name.trim() || !(num(i.price) >= 0) || String(i.price).trim() === "")) return toast("Each line needs a name and a price", true);
  const ph = f.phone.trim() ? usPhone(f.phone) : "";
  if (f.phone.trim() && !ph) return toast("The mobile number needs 10 digits", true);
  if (f.due && f.due < f.date) return toast("The due date is before the invoice date", true);
  const ow = ordWrong(f.ord); if (ow) return toast(ow, true);
  const form = { ...f, ord: ordClean(f.ord), phone: ph, items: items.map(i => ({ name: i.name.trim(), note: i.note.trim(), qty: Math.max(1, parseInt(i.qty) || 1), price: two(num(i.price)) })),
    fee: two(num(f.fee)), discount: two(num(f.discount)) };
  IV.busy = true; views.invoices.update();
  try { const r = await call("dash_invoice_save", { p_id: IV.edit, p_form: form }); IV.f = null; IV.edit = null; IV.busy = false; toast(r.pay === "online" ? "Saved. The pay link is being made." : "Invoice saved."); invShow(r); scrollTo(0, 0); loadInvoices(); }
  catch (e) { IV.busy = false; views.invoices.update(); toast(e.message, true); }
}
// The printed copy: the invoice alone on the page (everything else is hidden while printing). The iPhone app cannot
// print a page itself, so there the customer's copy opens in the phone's browser, which has its own Print button.
function invPrint(inv) {
  if (invInApp) { window.open(invLink(inv), "_blank", "noopener"); return; }
  const box = el("div", { id: "printbox" }, invoiceDoc(invView(inv), {}));
  const done = () => { document.documentElement.classList.remove("printing"); box.remove(); removeEventListener("afterprint", done); };
  document.body.append(box); document.documentElement.classList.add("printing"); addEventListener("afterprint", done);
  setTimeout(() => { try { window.print(); } catch (e) { done(); toast("This device cannot print from here. Use Copy link and open it in a browser.", true); } }, 120);
  setTimeout(done, 120000);
}
function invOrderBox(inv) {
  const o = ordFrom(inv.form.ord), body = el("div", { class: "ivordbox" }), hint = el("small", { class: "sub bad", id: "iv-ordhint" });
  if (o.kind === "none") o.kind = "";
  const draw = () => { hint.textContent = ""; body.replaceChildren(...ordFields(o, draw, inv.form.to_name, true).filter(Boolean)); };
  const save = B("Put it on the board", async () => {
    const w = ordWrong(o, true); if (w) { hint.textContent = w + "."; return; }
    save.disabled = true;
    try { const r = await call("dash_invoice_order", { p_id: inv.id, p_ord: ordClean(o) }); m.remove(); toast("It is on the board."); invShow(r); }
    catch (e) { save.disabled = false; hint.textContent = e.message; } }, "p", { id: "iv-ordsave" });
  const m = modal("Put this paid invoice on the board", el("p", { class: "sub", style: "margin:0" }, `${invNo(inv.number)} \u00b7 ${inv.form.to_name} \u00b7 ${money(inv.total)}. It becomes an order for the day you pick.`),
    body, hint, el("div", { class: "acts" }, save, B("No, go back", () => m.remove(), "q")));
  draw();
}
function invOpen(id) { clearTimeout(IV.timer); IV.cur = null; IV.f = null; IV.edit = null; IV.mode = "list"; go("invoices"); loadInvoice(id); }
function invPaidBox(inv) {
  const pick = how => { m.remove(); invDo("paid", { how }, "Marked paid."); };
  const m = modal("How was it paid?", el("p", { class: "sub", style: "margin:0" }, `${invNo(inv.number)} · ${inv.form.to_name} · ${money(inv.total)}. This only records the payment: no card is charged from here.`
      + (inv.pay === "online" ? " The online pay link stops working." : "")),
    el("div", { class: "ivways" }, [["cash", "Cash"], ["card reader", "Card reader"], ["zelle", "Zelle"], ["check", "Check"], ["other", "Other"]].map(([k, t]) => B(t, () => pick(k), "q"))),
    el("div", { class: "acts" }, B("No, go back", () => m.remove(), "q")));
}
// "Text it": to the number on the invoice, a number typed here, or someone picked from the Texts conversations.
// The text is written for you (with the link) and can be changed before it goes. It leaves from the shop's number.
function invTextBox(inv) {
  const link = invLink(inv), paid = inv.state === "paid";
  const write = first => `Hi${first ? " " + first : ""}, this is Blooming Treasure. ` + (paid ? `Thank you for your payment! Here is your receipt for ${money(inv.total)}: ${link}`
    : inv.pay === "online" ? `Here is your invoice ${invNo(inv.number)} for ${money(inv.total)}. You can view it and pay securely here: ${link} Thank you!`
    : `Here is your invoice ${invNo(inv.number)} for ${money(inv.total)}: ${link} You can pay at the shop or on delivery. Thank you!`);
  const threads = (chats && chats.threads) || [], known = ph => threads.some(t => t.phone === ph);
  const tel = el("input", { class: "in", type: "tel", inputmode: "tel", autocomplete: "off", placeholder: "Mobile number, e.g. 443 555 0123", "aria-label": "Mobile number", value: inv.form.phone ? phoneNice(inv.form.phone) : "" });
  const name = el("input", { class: "in", autocomplete: "off", placeholder: "Their first name", "aria-label": "Their first name", value: invFirst(inv.form.to_name) });
  const body = el("textarea", { class: "in", rows: 5, maxlength: 600, "aria-label": "The text" }); body.value = write(name.value.trim()); let mine = false;
  const ok = el("input", { type: "checkbox", id: "iv-ok" }), okRow = el("label", { for: "iv-ok", class: "ivok" }, ok, el("span", {}, "They asked me to text them at this number"));
  const sync = () => { okRow.hidden = known(usPhone(tel.value)); if (!mine) body.value = write(name.value.trim()); };
  tel.oninput = sync; name.oninput = sync; body.oninput = () => { mine = true; };
  const find = el("input", { class: "in", type: "search", placeholder: "Search your Texts conversations", "aria-label": "Search your Texts conversations" }), list = el("div", { class: "ivpick" });
  const drawList = () => { const q = find.value.trim().toLowerCase(), dg = q.replace(/\D/g, "");
    const ts = (!q ? threads : threads.filter(t => (t.name || "").toLowerCase().includes(q) || (dg.length >= 3 && String(t.phone).includes(dg)))).slice(0, 6);
    list.replaceChildren(...(ts.length ? ts.map(t => el("button", { type: "button", class: "ivp", onclick: () => { tel.value = phoneNice(t.phone); name.value = invFirst(/\d{4}/.test(t.name || "") ? "" : t.name); sync(); tel.focus(); } },
      el("b", {}, t.name || phoneNice(t.phone)), el("small", {}, phoneNice(t.phone)))) : [el("small", { class: "sub" }, threads.length ? "No conversation matches." : "No Texts conversations yet.")])); };
  find.oninput = drawList; drawList();
  let sending = false;
  const send = async () => {
    const ph = usPhone(tel.value), text = body.value.trim();
    if (!ph) { tel.focus(); return toast("Type the 10-digit mobile number", true); }
    if (!text.includes(link)) return toast("The link is missing from the text: put it back, or close and open this box again", true);
    if (!known(ph) && !ok.checked) { try { await call("dash_chat_send", { p_phone: ph, p_body: text }); } catch (e) {
        if (/has not texted the shop/.test(e.message)) { okRow.hidden = false; return toast("Tick the box first: only text someone who asked you to", true); } return toast(e.message, true); }
    } else {
      if (sending) return; sending = true;
      try { if (!known(ph)) await call("dash_chat_invite", { p_phone: ph, p_name: name.value.trim() }); await call("dash_chat_send", { p_phone: ph, p_body: text }); }
      catch (e) { sending = false; return toast(e.message, true); }
    }
    m.remove(); toast("Sent to " + phoneNice(ph) + ". It leaves from the shop's number in a few seconds.");
    invDo("sent", { phone: ph, name: name.value.trim() });
  };
  const m = modal(paid ? "Text the receipt" : "Text this invoice",
    el("div", { class: "ivtx" }, el("div", { class: "ivtx2" }, tel, name), okRow,
      el("details", { class: "ivfrom", open: !inv.form.phone || null }, el("summary", {}, "Or pick someone from Texts"), find, list),
      body, el("small", { class: "sub" }, "It goes from the shop's number, (443) 594-6464, between 7am and 9pm. The first text a number ever gets from the shop ends with the usual “Reply STOP” line.")),
    el("div", { class: "acts" }, B("Send text", send, "p"), B("No, go back", () => m.remove(), "q")));
  sync();
}

views.invoices = { title: "Invoices", icon: "invoice", mount(box) { this.box = box; if (IV.mode === "list") loadInvoices(); }, update() {
  const box = this.box;
  if (IV.mode === "form" && IV.f) return this.form(box);
  if (IV.mode === "doc" && IV.cur) return this.doc(box);
  // ---- the list
  const rows = IV.rows, s = IV.sums || {}, shown = !rows ? [] : rows.filter(r => IV.show === "all" || (IV.show === "open" ? r.state === "open" : r.state === IV.show));
  const chip = (k, t) => el("button", { type: "button", class: "chip" + (IV.show === k ? " on" : ""), "aria-pressed": String(IV.show === k), onclick: () => { IV.show = k; this.update(); } }, t);
  keepFocus(box, () => box.replaceChildren(
    el("div", { class: "ivhead" }, el("h1", {}, "Invoices"), B("+ New invoice", () => invNew(), "p")),
    el("div", { class: "stats ivstats" },
      el("div", { class: "stat" }, el("small", {}, "Waiting to be paid"), el("b", {}, money(s.open_total || 0)), el("small", {}, `${s.open_n || 0} invoice${s.open_n === 1 ? "" : "s"}`)),
      el("div", { class: "stat" }, el("small", {}, "Paid, last 30 days"), el("b", {}, money(s.paid_30 || 0)))),
    el("div", { class: "row" }, this.q || (this.q = el("input", { class: "in grow", type: "search", placeholder: "Name, company or invoice number", "aria-label": "Search invoices", value: IV.q,
        oninput: e => { IV.q = e.target.value.trim(); clearTimeout(this.t); this.t = setTimeout(loadInvoices, 350); } })),
      el("div", { class: "chips" }, chip("all", "All"), chip("open", "Waiting"), chip("paid", "Paid"), chip("void", "Cancelled"))),
    !rows ? el("div", { class: "card empty" }, "Loading…")
    : !shown.length ? el("div", { class: "card ivempty" }, el("b", {}, rows.length ? "Nothing here." : "No invoices yet."),
        el("p", { class: "sub" }, "Make one for anything that is not a normal order: an event, a wedding deposit, a business account, a custom job. Send it by text with a link to pay, or take cash."), !rows.length && B("+ New invoice", () => invNew(), "p"))
    : el("div", { class: "ivlist" }, shown.map(r => { const [t, c] = invState(r);
        return el("button", { type: "button", class: "ivrow", "data-id": r.id, onclick: () => { IV.mode = "doc"; IV.cur = null; loadInvoice(r.id); } },
          el("span", { class: "ivr1" }, el("b", {}, r.to_name || "No name"), el("small", {}, [invNo(r.number), r.title || r.company, fmtDate(r.date)].filter(Boolean).join(" · "))),
          el("span", { class: "ivr2" }, el("b", {}, money(r.total)), el("span", { class: "ivst " + c }, t),
            el("small", {}, r.pay === "online" ? "Online" + (r.state === "open" && r.sent_n ? " · sent" : "") : "In person"))); }))));
}, form(box) {
  const f = IV.f, edit = !!IV.edit;
  const prev = el("div", { class: "ivprev" }), tot = el("div", { class: "ivtot" });
  const paint = () => { const t = invTotals(f);
    tot.replaceChildren(el("span", {}, "Subtotal ", el("b", {}, money(t.subtotal))), Number(t.discount) > 0 && el("span", {}, "Discount ", el("b", {}, "− " + money(t.discount))), Number(t.fee) > 0 && el("span", {}, (f.fee_name.trim() || "Delivery") + " ", el("b", {}, money(t.fee))),
      f.tax && el("span", {}, "Tax 6% ", el("b", {}, money(t.tax))), el("span", { class: "big" }, "Total ", el("b", {}, money(t.total))));
    prev.replaceChildren(invoiceDoc(invDraft(f, edit && IV.cur ? IV.cur.number : ""), {})); };
  let pt = 0; const later = () => { clearTimeout(pt); pt = setTimeout(paint, 140); };
  const inp = (key, attrs, obj = f) => el("input", { class: "in", autocomplete: "off", value: obj[key], oninput: e => { obj[key] = e.target.value; later(); }, ...attrs });
  const lab = (text, node, cls = "") => el("label", { class: "ivf " + cls }, el("span", {}, text), node);
  const payBtn = (k, t, sub) => el("button", { type: "button", class: "ivpay" + (f.pay === k ? " on" : ""), "aria-pressed": String(f.pay === k), onclick: () => { f.pay = k; this.form(box); } }, el("b", {}, t), el("small", {}, sub));
  const lines = f.items.map((it, n) => { const sugg = el("div", { class: "ivsugg" });
    const nameIn = inp("name", { placeholder: "What it is, e.g. Bridal bouquet", "aria-label": "Line " + (n + 1) + " name", maxlength: 120, oninput: e => { it.name = e.target.value; later();
      const hits = catFind(it.name).filter(p => !p.plain).slice(0, 4);
      sugg.replaceChildren(...hits.map(p => { const v = (p.v && p.v[0]) || []; return el("button", { type: "button", onclick: () => { it.name = p.t + (v[0] && p.v.length > 1 ? " - " + v[0] : ""); if (v[1]) it.price = v[1]; this.form(box); } }, p.t, v[1] && el("small", {}, " " + money(v[1]))); })); } }, it);
    return el("div", { class: "ivline" }, nameIn,
      inp("note", { placeholder: "Details (optional)", "aria-label": "Line " + (n + 1) + " details", maxlength: 200, class: "in ivnote" }, it),
      el("div", { class: "ivnums" }, el("span", { class: "ivq" }, el("small", {}, "Qty"), inp("qty", { type: "number", min: 1, max: 999, inputmode: "numeric", "aria-label": "Line " + (n + 1) + " quantity" }, it)),
        el("span", { class: "ivp$" }, el("small", {}, "Price each"), inp("price", { inputmode: "decimal", placeholder: "0.00", "aria-label": "Line " + (n + 1) + " price" }, it)),
        f.items.length > 1 && B("Remove", () => { f.items.splice(n, 1); this.form(box); }, "s q", { "aria-label": "Remove line " + (n + 1) })), sugg); });
  const dueChip = (t, days) => el("button", { type: "button", class: "chip", onclick: () => { f.due = days == null ? "" : new Date(new Date(f.date + "T12:00:00").getTime() + days * 864e5).toISOString().slice(0, 10); this.form(box); } }, t);
  const taxBox = el("input", { type: "checkbox", id: "iv-tax", checked: f.tax || null, onchange: e => { f.tax = e.target.checked; later(); } });
  const notes = el("textarea", { class: "in", rows: 3, maxlength: 700, placeholder: "A note on the invoice (optional): what the deposit covers, when the rest is due…", "aria-label": "Note on the invoice", oninput: e => { f.notes = e.target.value; later(); } }); notes.value = f.notes;
  catLoad().catch(() => {});
  // (068) after "Fill it from a screenshot": what is still missing, kept up to date while typing
  const needBox = el("div", { id: "iv-need", class: "ivneed" }); invNeedBox(needBox, f); box.oninput = () => invNeedBox(needBox, f);
  keepFocus(box, () => box.replaceChildren(
    el("div", { class: "ivhead" }, el("h1", {}, edit ? "Change invoice " + invNo(IV.cur && IV.cur.number) : "New invoice"),
      !edit && B("Fill it from a screenshot", () => invShotBox(), "s", { id: "iv-shot" }),
      B("Cancel", async () => { if (f.to_name.trim() || f.items.some(i => i.name.trim())) { if (!await ask("Leave without saving this invoice?", "Yes, leave")) return; } edit && IV.cur ? (IV.f = null, IV.edit = null, invShow(IV.cur), views.invoices.update()) : invList(); }, "q")),
    el("div", { class: "ivgrid" },
      el("div", { class: "ivform card" }, needBox,
        el("h3", {}, "How will it be paid?"),
        el("div", { class: "ivpays" }, payBtn("online", "Online, with a pay link", "They pay by card from the link you send. It marks itself paid."), payBtn("person", "In person", "Cash, card reader, Zelle or check. You mark it paid.")),
        el("h3", {}, "Who is it for?"),
        el("div", { class: "ivtwo" }, lab("Name", inp("to_name", { placeholder: "Dana Hartley", maxlength: 80, id: "iv-name" })), lab("Company (optional)", inp("company", { maxlength: 80 }))),
        el("div", { class: "ivtwo" }, lab("Mobile (to text it)", inp("phone", { type: "tel", inputmode: "tel", placeholder: "443 555 0123" })), lab("Email (optional)", inp("email", { type: "email", inputmode: "email" }))),
        el("h3", {}, "The invoice"),
        lab("What it is for (shows as a headline, optional)", inp("title", { placeholder: "Flowers for the Hartley wedding", maxlength: 80 })),
        el("div", { class: "ivtwo" }, lab("Invoice date", inp("date", { type: "date" })),
          el("div", { class: "ivf" }, el("span", {}, "Due (empty = on receipt)"), inp("due", { type: "date", "aria-label": "Due date" }), el("div", { class: "chips ivdue" }, dueChip("On receipt", null), dueChip("7 days", 7), dueChip("14 days", 14), dueChip("30 days", 30)))),
        el("h3", {}, "Lines"), lines, B("+ Add a line", () => { if (f.items.length >= 20) return toast("20 lines at most", true); f.items.push({ name: "", note: "", qty: 1, price: "" }); this.form(box); }, "q"),
        el("div", { class: "ivtwo ivthree" }, lab("Discount $", inp("discount", { inputmode: "decimal", placeholder: "0.00" })), lab("Delivery / service $", inp("fee", { inputmode: "decimal", placeholder: "0.00" })),
          lab("Called", inp("fee_name", { maxlength: 40, placeholder: "Delivery" }))),
        el("label", { for: "iv-tax", class: "ivok" }, taxBox, el("span", {}, "Add Maryland sales tax (6%) on the lines. Delivery / service is not taxed.")),
        notes, tot,
        el("h3", { id: "iv-ordh" }, "When it is paid, what goes on the board?"),
        ...ordFields(f.ord, () => this.form(box), f.to_name.trim()),
        f.ord.kind && f.ord.kind !== "none" ? el("small", { class: "sub" }, "Once the invoice is paid, this order shows on Today for that day, like any other order.") : null,
        el("div", { class: "acts ivsave" }, B(IV.busy ? "Saving…" : edit ? "Save the changes" : "Save invoice", invSave, "p", { id: "iv-save" }))),
      el("div", { class: "ivside" }, el("small", { class: "sub" }, "This is how the customer sees it:"), prev))));
  paint();
}, doc(box) {
  const inv = IV.cur, open = inv.state === "open", online = inv.pay === "online", ls = inv.link_state, sent = inv.sent || [];
  const say = inv.state === "paid" ? `Paid ${inv.paid && inv.paid.at ? fmtStamp(inv.paid.at) : ""}` + (inv.paid && inv.paid.how ? `, by ${inv.paid.how}` : "") + (inv.paid && inv.paid.order ? ` (Shopify order ${inv.paid.order})` : inv.paid && inv.paid.by ? `, marked by ${inv.paid.by}` : "") + "."
    : inv.state === "void" ? "Cancelled. The customer's link says so, and nothing can be paid on it."
    : !online ? "Waiting to be paid in person. Mark it paid when the money is in."
    : ls === "ready" ? "The pay link is ready. It marks itself paid when the customer pays."
    : ls === "failed" ? "The pay link could not be made: " + (inv.link_error || "no reason given") : "The shop PC is making the pay link… a few seconds.";
  const warn = ls === "paid_twice" ? el("div", { class: "ivwarn" }, inv.link_error || "This invoice was also paid by card online. Look at it in Shopify.") : null;
  const mail = open && inv.form.email ? "mailto:" + inv.form.email + "?subject=" + encodeURIComponent("Your invoice from Blooming Treasure")
    + "&body=" + encodeURIComponent(`Hi ${invFirst(inv.form.to_name)},\n\nHere is your invoice ${invNo(inv.number)} for ${money(inv.total)}` + (online ? ". You can view it and pay securely here:" : ":") + `\n${invLink(inv)}\n\nThank you!\nBlooming Treasure\n(443) 930-5040`) : "";
  const od = inv.form.ord, ob = inv.order, oerr = inv.paid && inv.paid.order_error;
  const board = ob ? el("div", { class: "ivboard" + (ob.status === "cancelled" ? " off" : ""), id: "iv-board" },
        el("span", {}, ob.status === "cancelled" ? "Its order on the board is cancelled." : `On the board: ${ordSay({ kind: ob.fulfil, day: ob.due_date, win: ob.due_window })}.`), B("Open the order", () => openOrder(ob.id), "s q", { id: "iv-order" }))
    : inv.state === "paid" ? el("div", { class: "ivboard", id: "iv-board" }, el("span", { class: oerr ? "bad" : "" }, oerr ? "The order could not be put on the board: " + oerr : "Not on the board: it was saved as only a bill."),
        B("Put it on the board", () => invOrderBox(inv), "s q", { id: "iv-toboard" }))
    : inv.state === "open" ? el("div", { class: "ivboard", id: "iv-board" }, el("span", {}, od && od.kind && od.kind !== "none" ? `When it is paid it goes on the board: ${ordSay(od)}. ${od.tell ? "The customer gets the usual order updates." : "No automatic messages to the customer."}` : "Only a bill: nothing goes on the board when it is paid. Use Edit to change that.")) : null;
  const acts = el("div", { class: "acts ivacts" },
    inv.state !== "void" && B(inv.state === "paid" ? "Text the receipt" : "Text it", () => invTextBox(inv), "p", { id: "iv-text" }),
    inv.state !== "void" && B("Copy link", () => copyText(invLink(inv), "Link"), "q", { id: "iv-copy" }),
    mail && el("a", { class: "btn q", href: mail }, "Email it"),
    open && online && ls === "ready" && inv.pay_url && el("a", { class: "btn q", href: inv.pay_url + (inv.pay_url.includes("?") ? "&" : "?") + "skip_shop_pay=true", target: "_blank", rel: "noopener", title: "Opens Shopify's secure pay page so you can type the customer's card for them (a phone payment)." }, "Type their card"),
    open && B("Mark paid", () => invPaidBox(inv), "q", { id: "iv-paid" }),
    B(invInApp ? "Open to print" : "Print / PDF", () => invPrint(inv), "q", { id: "iv-print" }),
    open && ls !== "working" && B("Edit", () => invNew(inv), "q", { id: "iv-edit" }),
    open && online && ls === "failed" && B("Try the pay link again", () => invDo("retry"), "q"),
    open && B("Cancel invoice", async () => await ask(`Cancel invoice ${invNo(inv.number)} for ${inv.form.to_name}? Its link will say it was cancelled` + (online ? " and the pay link stops working." : "."), "Yes, cancel it") && invDo("void", {}, "Invoice cancelled."), "q d", { id: "iv-void" }),
    inv.state === "void" && B("Bring it back", () => invDo("unvoid", {}, "The invoice is open again."), "q"),
    inv.state === "paid" && !(inv.paid && inv.paid.order) && B("Not paid after all", async () => await ask("Mark this invoice as NOT paid again?" + (ob && ob.status !== "cancelled" ? " Its order on the board is cancelled too, and its messages that have not gone out yet are stopped." : ""), "Yes, not paid") && invDo("unpaid"), "q"));
  box.replaceChildren(
    el("div", { class: "ivhead" }, el("button", { type: "button", class: "ivback", onclick: invList }, "‹ All invoices"), el("h1", {}, "Invoice " + invNo(inv.number))),
    el("div", { class: "ivbar card" }, el("div", { class: "ivsay" }, el("span", { class: "ivst " + invState({ ...inv, due: inv.form.due })[1] }, invState({ ...inv, due: inv.form.due })[0]), el("span", {}, say)),
      warn, acts, board,
      el("small", { class: "sub" }, [`Made ${fmtStamp(inv.at)}${inv.by ? " by " + inv.by : ""}`, sent.length && "texted to " + sent.slice(-3).map(x => (x.name ? x.name + " " : "") + "(…" + x.to + ") " + fmtStamp(x.at)).join("; "),
        inv.seen_at ? "the customer last opened it " + fmtStamp(inv.seen_at) : inv.state !== "void" && "the customer has not opened it yet"].filter(Boolean).join(" · ") + ".")),
    el("div", { class: "ivprev solo" }, invoiceDoc(invView(inv), {})));
} };

views.deliveries = { title: "Deliveries", cls: "dc", mount(box) {
  const S = this;
  S.box = box;
  S.date = el("input", { type: "date", "aria-label": "Pick any day", onchange: e => dlvPick(e.target.value), onclick: e => { try { e.target.showPicker(); } catch (x) { /* older browsers open it themselves */ } } });
  S.dateText = el("span", {}, "Pick a day");
  S.dateChip = el("label", { class: "chip daypick", title: "Pick any day" }, icon("today", 14), S.dateText, S.date);
  S.days = el("div", { class: "chips dc-days" }); S.sub = el("span", { class: "sub dc-sub" });
  S.modes = el("div", { class: "seg2", role: "group", "aria-label": "Layout" });
  S.counts = el("div", { class: "dc-counts", role: "group", "aria-label": "Show only" }); S.attn = el("div", { class: "dc-attn" });
  S.search = el("input", { type: "search", class: "in dc-search", placeholder: "Find name, address, ZIP…", "aria-label": "Find a delivery in this list", oninput: e => { D.q = e.target.value; S.update(); } });
  S.sort = select([["urgent", "Most urgent first"], ["driver", "By driver"], ["zip", "By town and ZIP"]], D.sort, v => { D.sort = v; dcKeep(); S.update(); }, "Sort the list");
  S.panes = el("div", { class: "seg2 dc-panes", role: "tablist", "aria-label": "Queue or route draft" });
  S.bulk = el("div", { class: "dc-bulk" }); S.list = el("div", { class: "dc-list", "aria-live": "off" }); S.draft = el("div", { class: "dc-draft" });
  S.qtop = el("div", { class: "dc-qtop" }, S.search, S.sort);
  S.queue = el("section", { class: "dc-queue", "aria-label": "Delivery queue" }, S.panes, S.qtop, S.bulk, S.list, S.draft);
  S.map = el("div", { class: "map dcmap" }); S.key = el("div", { class: "mapkey" }); S.info = el("div", { class: "dc-info" });
  S.fitBtn = el("button", { class: "btn s q", type: "button", title: "Show every stop and driver for this day", onclick: () => { D.fit++; S.update(); } }, "Fit all");
  S.fullBtn = el("button", { class: "btn s q", type: "button", onclick: () => { D.full = !D.full; S.update(); } });
  S.mapBox = el("section", { class: "dc-mapbox", "aria-label": "Map of this day's deliveries" }, S.map, el("div", { class: "dc-mapbtns" }, S.fitBtn, S.fullBtn), S.info);
  S.drvSum = el("span", { class: "dc-drvsum" });
  S.drvHead = el("button", { class: "dc-drvhead", type: "button", onclick: () => { D.drv = !D.drv; dcKeep(); S.update(); } }, el("b", {}, "Drivers and routes"), S.drvSum, el("span", { class: "dc-chev", "aria-hidden": "true" }));
  S.drvBody = el("div", { class: "dc-drvbody" });
  S.drv = el("section", { class: "dc-drv", "aria-label": "Drivers and routes" }, S.drvHead, S.drvBody);
  S.tabs = el("div", { class: "seg2 dc-tabs", role: "tablist", "aria-label": "Part of the screen" });
  S.right = el("div", { class: "dc-right" }, el("div", { class: "dc-mapwrap" }, S.mapBox, S.key), S.drv);
  S.work = el("div", { class: "dc-work" }, S.queue, S.right);
  box.append(el("div", { class: "dc-head" }, el("h1", {}, "Deliveries"), S.days, S.dateChip, S.sub, el("div", { class: "grow" }), S.modes),
    el("div", { class: "dc-bar" }, S.counts, S.attn), S.tabs, S.work);
}, hover(id, on) { const m = this.map._mk && this.map._mk[id]; if (m) m.classList.toggle("hi", on); },
pick(id) {      // a pin was clicked: first click finds its row, a second one opens the order (phones: opens at once)
  if (D.hot === id || !DC_WIDE.matches) { D.hot = id; return openOrder(id); }
  D.hot = id; if (D.pane === "draft" && !(D.plan.ids || []).includes(id)) D.pane = "queue";
  this.update();
  const row = this.list.querySelector(`[data-id="${id}"]`) || this.draft.querySelector(`[data-id="${id}"]`); if (row) row.scrollIntoView({ block: "nearest" });
}, update() {
  const S = this, t = home.today, day = dlvDate(), wide = DC_WIDE.matches, top = document.querySelector(".top");
  loadGeo(); loadSeen();
  if (top) S.box.style.setProperty("--top-h", top.offsetHeight + "px");
  if (D.plan.day !== D.day) { D.plan.day = D.day; D.plan.ids = null; }      // another day = another route
  // ---- the day's deliveries
  const here = new Set(home.orders.map(o => o.id)), dlv = o => o.fulfil === "delivery" && o.status !== "cancelled";
  const xs = D.day === "today" ? home.orders.filter(o => dlv(o) && (o.status === "delivered" || !o.due_date || o.due_date <= t))
    : [...home.orders.filter(o => dlv(o) && o.due_date === day), ...(isDate(D.day) && D.got === day ? D.rows.filter(o => !here.has(o.id) && dlv(o)) : [])];
  const live = xs.filter(open_), cand = S.cand = live.filter(canPlan), loading = isDate(D.day) && D.got !== day;
  for (const id of [...D.sel]) if (!cand.some(o => o.id === id)) D.sel.delete(id);      // delivered, cancelled or given to Burq meanwhile
  if (D.pane === "draft" && !D.plan.driver) D.pane = "queue";
  // ---- header: day, counters (also filters), what needs attention
  S.days.replaceChildren(
    el("button", { class: "chip dc-step", type: "button", title: "The day before", "aria-label": "The day before", onclick: () => dlvPick(addDays(day, -1)) }, "‹"),
    ...[["today", "Today"], ["tomorrow", "Tomorrow"]].map(([v, text]) => el("button", { class: "chip", type: "button", "aria-pressed": String(D.day === v), onclick: () => dlvPick(v === "today" ? t : addDays(t, 1)) }, text)),
    el("button", { class: "chip dc-step", type: "button", title: "The day after", "aria-label": "The day after", onclick: () => dlvPick(addDays(day, 1)) }, "›"));
  if (document.activeElement !== S.date) S.date.value = isDate(D.day) ? D.day : "";
  S.dateChip.classList.toggle("on", isDate(D.day)); S.dateText.textContent = isDate(D.day) ? fmtDate(D.day) : "Pick a day";
  S.sub.textContent = new Date(day + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }) + (loading ? " · loading…" : "");
  const FIL = { none: noDriver, ready: o => o.status === "ready", out: o => o.status === "out", done: o => o.status === "delivered" };
  const attn = dlvAttention(xs), attnOf = Object.fromEntries(attn.map(a => [a[0], a[2]]));
  const attnKeys = (k, list) => k === "wrote" ? [] : list.map(o => k === "leave" ? leaveRisk(o).key : k + ":" + o.id);      // "driver wrote" clears itself when it is read
  if (D.f.startsWith("a:") && !attnOf[D.f.slice(2)]) D.f = "";
  const setF = v => { D.f = D.f === v ? "" : v; D.fit++; S.update(); };
  S.counts.replaceChildren(...[["", "Scheduled", xs.length], ["none", "Unassigned", xs.filter(FIL.none).length], ["ready", "Ready", xs.filter(FIL.ready).length], ["out", "On route", xs.filter(FIL.out).length], ["done", "Delivered", xs.filter(FIL.done).length]]
    .map(([v, text, n]) => el("button", { class: "dc-c" + (v === "none" && n ? " warn" : ""), type: "button", "aria-pressed": String(D.f === v), title: v ? `Show only: ${text.toLowerCase()}` : "Show every delivery of this day", onclick: () => { D.f = v; D.fit++; S.update(); } }, el("b", {}, n), el("span", {}, text))));
  const geoBad = isOwner() ? home.drivers.map(d => [d, geoSay(GEO.rows.find(g => g.id === d.id))]).filter(x => x[1] && x[1].bad) : [];
  const chips = [
    ...attn.map(([k, words, list, bad]) => { const keys = attnKeys(k, list), seen = isSeen(keys);
      const chip = el("button", { class: "dc-a" + (seen ? " seen" : bad ? " bad" : ""), type: "button", "aria-pressed": String(D.f === "a:" + k), title: list.slice(0, 8).map(label).join(", ") + (list.length > 8 ? "…" : ""),
        onclick: () => list.length === 1 && D.f !== "a:" + k ? (D.hot = list[0].id, openOrder(list[0].id)) : setF("a:" + k) }, el("b", {}, list.length), " " + words + (list.length === 1 ? ": " + firstName(list[0]) : "") + (seen ? " · seen" : ""));
      return keys.length ? el("span", { class: "dc-aw" + (seen ? " seen" : "") }, chip, el("button", { class: "dc-as", type: "button", "aria-label": (seen ? "Show as new again: " : "Mark as seen: ") + words,
        title: seen ? "Show this as new again" : "I have seen this: keep it listed, quietly, until it is fixed", onclick: () => markSeen(keys, !seen) }, seen ? "↺" : "✓")) : chip; }),
    ...geoBad.map(([d]) => el("button", { class: "dc-a bad", type: "button", title: "Open Drivers and routes", onclick: () => { D.drv = true; D.tab = "drivers"; S.update(); S.drv.scrollIntoView({ block: "nearest" }); } }, `${d.name.split(" ")[0]}'s phone is not sharing its location`))];
  chips.sort((a, b) => a.classList.contains("seen") - b.classList.contains("seen"));      // seen ones go to the back
  const room = wide ? 4 : 0, cut = chips.length > room + (wide ? 1 : 0) && !D.allAttn, serious = attn.some(a => a[3] && !isSeen(attnKeys(a[0], a[2]))) || geoBad.length > 0;
  S.attn.replaceChildren(...(chips.length ? [wide && el("span", { class: "dc-al" }, "Needs attention"), ...(cut ? chips.slice(0, room) : chips),
    (cut || D.allAttn) && el("button", { class: "dc-a dc-amore" + (!wide && cut && serious ? " bad" : ""), type: "button", "aria-expanded": String(!cut), onclick: () => { D.allAttn = !D.allAttn; S.update(); } },
      cut ? (wide ? `+ ${chips.length - room} more` : `Needs attention (${chips.length})`) : "Show fewer")] : []));
  // ---- layout switches
  const mode = wide ? D.mode : "dispatch";
  S.modes.hidden = !wide;
  S.modes.replaceChildren(...[["dispatch", "Dispatch", "Queue and map side by side"], ["list", "List", "The queue across the whole screen, without the map"]].map(([v, text, tip]) =>
    el("button", { type: "button", "aria-pressed": String(mode === v), title: tip, onclick: () => { D.mode = v; D.full = false; D.fit++; dcKeep(); S.update(); } }, text)));
  S.tabs.hidden = wide;
  S.tabs.replaceChildren(...[["queue", `Queue (${xs.length})`], ["map", "Map"], ["drivers", "Drivers"]].map(([v, text]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(D.tab === v), onclick: () => { D.tab = v; D.fit++; S.update(); } }, text)));
  S.work.className = "dc-work " + mode + (D.full ? " full" : ""); S.work.dataset.tab = D.tab;
  S.box.classList.toggle("dc-tall", wide);
  // ---- the queue
  const q = D.q.trim().toLowerCase(), hay = o => [who(o), o.recipient && o.recipient.address, o.city, o.zip, ordNo(o.order), o.arrangement, o.delivery && o.delivery.driver].filter(Boolean).join(" ").toLowerCase();
  let rows = xs.filter(o => (D.f.startsWith("a:") ? attnOf[D.f.slice(2)].includes(o) : !D.f || FIL[D.f](o)) && (!q || hay(o).includes(q)));
  const trouble = new Set(attn.filter(a => a[3]).flatMap(a => a[2].map(o => o.id)));
  const ST_RANK = { ready: 0, preparing: 1, received: 2, out: 3 }, due = o => deadline(o) || (windowRank(o) === 3 ? 9e15 : 8e15);
  const cmp = { urgent: (a, b) => (open_(b) - open_(a)) || (trouble.has(b.id) - trouble.has(a.id)) || (open_(a) ? due(a) - due(b) || ST_RANK[a.status] - ST_RANK[b.status] : String(b.delivered_at || "").localeCompare(String(a.delivered_at || ""))) || who(a).localeCompare(who(b)),
    driver: (a, b) => (open_(b) - open_(a)) || dlvGroup(a).localeCompare(dlvGroup(b)) || ((a.delivery && a.delivery.stop) || 999) - ((b.delivery && b.delivery.stop) || 999) || due(a) - due(b),
    zip: (a, b) => (open_(b) - open_(a)) || String(a.zip || "~").localeCompare(String(b.zip || "~")) || String(a.city || "").localeCompare(String(b.city || "")) || who(a).localeCompare(who(b)) };
  const dlvGroup = o => !open_(o) ? "~Delivered" : noDriver(o) ? " No driver yet" : burqLive(o) ? "Burq couriers" : (o.delivery.driver || "Driver");
  rows = rows.slice().sort(cmp[D.sort] || cmp.urgent);
  const timeTag = o => { const by = deadline(o), w = o.due_window, other = o.due_date !== day && open_(o) ? dayLabel(o.due_date) + " · " : "";
    if (!open_(o)) return null;
    return by ? el("span", { class: "dq-t timed", title: "Promised by this time" }, other + "By " + hourName(by)) : w ? el("span", { class: "dq-t", title: "The time the customer chose" }, other + w)
      : el("span", { class: "dq-t none", title: "This order has no delivery time on it. It is not guessed." }, other + "No time set"); };
  const qcard = o => {
    const can = canPlan(o), on = D.sel.has(o.id), pr = prodState(o), ds = dlvState(o), tel = o.recipient && o.recipient.phone, stuck = notOut(o), late = lateFor(o);
    const fit = can && D.pane !== "draft" ? fitHint(o, cand) : null;      // a stop nobody has yet, while a driver already has a route
    return el("div", { class: "tk dq" + (on ? " sel" : "") + (D.hot === o.id ? " hot" : "") + (trouble.has(o.id) ? " bad" : "") + (open_(o) ? "" : " done"), "data-id": o.id, role: "button", tabindex: 0, draggable: can && wide ? "true" : null,
      "aria-label": `${label(o)}. ${open_(o) ? pr[0] + ". " : ""}${ds[0]}. Open this order`,
      onclick: () => { D.hot = o.id; openOrder(o.id); }, onmouseenter: () => S.hover(o.id, true), onmouseleave: () => S.hover(o.id, false), onfocus: () => S.hover(o.id, true), onblur: () => S.hover(o.id, false),
      ondragstart: e => { const ids = on ? [...D.sel] : [o.id]; e.dataTransfer.setData("text/plain", ids.join(",")); e.dataTransfer.effectAllowed = "move"; S.dragging = ids; S.work.classList.add("dragging"); },
      ondragend: () => { S.dragging = null; S.work.classList.remove("dragging"); } },
      can ? el("label", { class: "dq-ck", title: "Tick to put this stop on a route", onclick: e => e.stopPropagation() }, el("input", { type: "checkbox", checked: on, "aria-label": "Select " + label(o), onclick: e => e.stopPropagation(),
        onchange: e => { if (e.target.checked) D.sel.add(o.id); else D.sel.delete(o.id); S.update(); } }))
        : el("span", { class: "dq-ck g", "aria-hidden": "true" }, o.status === "delivered" ? "✓" : o.status === "out" ? "➜" : burqLive(o) ? "B" : ""),
      el("div", { class: "dq-m" },
        el("div", { class: "dq-1" }, el("b", {}, who(o) || ordNo(o.order)), timeTag(o)),
        el("small", { class: "dq-2" }, o.recipient && o.recipient.address ? [o.recipient.address, o.city, o.zip].filter(Boolean).join(", ") : "No address on this order"),
        el("div", { class: "dq-3" }, chTag(o), el("small", {}, [o.arrangement, ordNo(o.order)].filter(Boolean).join(" · "))),
        el("div", { class: "dq-4" }, open_(o) && el("span", { class: "ps " + pr[1], title: "Production: how far the flowers are" }, pr[0]), el("span", { class: "ds " + ds[1], title: "Delivery: who has it and where it stands" }, ds[0]),
          o.problem === "delayed" && el("span", { class: "tag b" }, "Running late"), late && el("span", { class: "tag b" }, late), stuck && el("span", { class: "tag b" }, "Not out yet"),
          open_(o) && !stopAt(o) && el("span", { class: "tag w", title: "This address has no point on the map yet, so it has no pin and counts as a guess in route distances." }, "Not on the map"),
          o.chat && o.chat.drv > 0 && el("span", { class: "tag b" }, "Driver wrote"), isOwner() && o.courier_cost != null && el("small", {}, "Burq charged " + money(o.courier_cost / 100))),
        fit && el("div", { class: "dq-fit", onclick: e => e.stopPropagation() }, el("small", {}, fit.text),
          fit.ids && B("Add to draft", () => dcDraftExact(fit.d.id, fit.ids), "s q", { title: "Opens the route draft with this stop in that place. Nothing is sent until you press the draft's green button." })),
        open_(o) && el("div", { class: "dq-5", onclick: e => e.stopPropagation() },
          can && driverPick(o), can && burqLine(o, true), o.status === "out" && shopHas(o) && givePick(o),
          shopHas(o) && B("Take it back", () => takeBack(o), "s q", { title: o.status === "out" ? "Undoes \"on its way\" and takes it off this driver's route. It waits for a driver again." : "Takes it off this driver's route. It waits for a driver again." }),
          tel && el("a", { class: "btn s q dq-call", href: "tel:" + tel, title: "Call the recipient: " + phoneNice(tel), "aria-label": "Call " + (who(o) || "the recipient") }, icon("phone", 14), el("span", {}, "Call")))));
  };
  const selectable = rows.filter(canPlan), allOn = selectable.length > 0 && selectable.every(o => D.sel.has(o.id)), nSel = D.sel.size;
  S.bulk.replaceChildren(
    el("label", { class: "check dc-all" }, el("input", { type: "checkbox", checked: allOn, disabled: !selectable.length, "aria-label": "Select every delivery shown that can go on a route",
      onchange: e => { for (const o of selectable) { if (e.target.checked) D.sel.add(o.id); else D.sel.delete(o.id); } S.update(); } }), el("span", {}, nSel ? `${nSel} selected` : selectable.length ? `Select all (${selectable.length})` : "Nothing to select")),
    nSel > 0 && el("select", { class: "in dc-give", "aria-label": `Put the ${nSel} selected on a route for a driver`, disabled: busy, onchange: e => e.target.value && dcDraft(e.target.value, [...D.sel]) },
      el("option", { value: "" }, `Route for… (${nSel})`), home.drivers.map(d => el("option", { value: d.id }, d.name))),
    nSel > 0 && B("Clear", () => { D.sel.clear(); S.update(); }, "s q"),
    !nSel && cand.some(noDriver) && home.drivers.length > 0 && B(`Suggest routes (${cand.filter(noDriver).length})`, () => suggestBox(cand), "s q", { title: "Splits the stops nobody has yet between the drivers you tick, as drafts. Nothing is assigned." }),
    !nSel && el("small", { class: "sub dc-hint" }, wide ? "Tick stops, or drag one onto a driver, to draft a route." : "Tick stops to draft a route."),
    ...(() => {      // routes that were suggested and not sent yet: one tap opens each as a draft
      if (!D.sug || D.sug.day !== D.day) return [];
      const ok = new Map(cand.map(o => [o.id, o])), todo = D.sug.routes.filter(r => r.added.some(id => ok.has(id) && noDriver(ok.get(id))));
      if (!todo.length) { D.sug = null; return []; }
      return [el("div", { class: "dc-sug" }, el("small", {}, "Suggested:"), todo.map(r => B(`${home.drivers.find(d => d.id === r.id).name.split(" ")[0]}: ${r.ids.filter(id => ok.has(id)).length} stops, open draft`, () => dcDraftExact(r.id, r.ids.filter(id => ok.has(id))), "s q")),
        B("Clear", () => { D.sug = null; S.update(); }, "s q"))];
    })());
  const head = (text, n) => el("h3", { class: "dq-h" }, text, el("span", {}, n));
  const out = [];
  if (D.sort === "driver") { let g = null; for (const o of rows) { const k = dlvGroup(o).replace(/^[ ~]/, ""); if (k !== g) { g = k; out.push(head(k, rows.filter(x => dlvGroup(x).replace(/^[ ~]/, "") === k).length)); } out.push(qcard(o)); } }
  else { const done = rows.filter(o => !open_(o)); out.push(...rows.filter(open_).map(qcard)); if (done.length) out.push(head("Delivered", done.length), ...done.map(qcard)); }
  const keepY = S.list.scrollTop;
  S.list.replaceChildren(...(out.length ? out : [el("div", { class: "empty dc-empty" }, loading ? "Loading this day…" : !xs.length ? "No deliveries for this day yet." : "Nothing matches. ", xs.length && !loading ? B("Show all", () => { D.f = ""; D.q = ""; S.search.value = ""; S.update(); }, "s q") : null)]));
  S.list.scrollTop = keepY;
  // ---- queue or route draft
  const drv = home.drivers.find(d => d.id === D.plan.driver), draftOn = D.pane === "draft" && !!drv;
  S.panes.hidden = !drv;
  S.panes.replaceChildren(...[["queue", `Queue (${rows.length})`], ["draft", "Route draft" + (drv ? ": " + drv.name.split(" ")[0] : "")]].map(([v, text]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(D.pane === v), onclick: () => { D.pane = v; S.update(); } }, text)));
  S.qtop.hidden = S.bulk.hidden = S.list.hidden = draftOn; S.draft.hidden = !draftOn;
  S.draft.replaceChildren(...(draftOn ? [routePlanner(cand)] : []));
  // ---- drivers and routes (and the lines for the map)
  const planned = drv && D.plan.ids ? D.plan.ids : [], n = id => planned.indexOf(id) + 1;
  const path = planned.map(id => live.find(o => o.id === id)).filter(o => o && stopAt(o)).map(o => [stopAt(o).lat, stopAt(o).lng]);
  const lg = D.plan.legs, road = planned.length && lg && lg.road && lg.key === planned.join(",") ? lg.road : null;
  const sentAs = planned.length && planned.every((id, i) => { const o = live.find(x => x.id === id); return o && ownDriver(o) === drv.id && o.delivery.stop === i + 1; });
  const routeOf = id => { const all = xs.filter(o => ownDriver(o) === id);
    return [...all.filter(o => o.status === "delivered").sort((a, b) => String(a.delivered_at || "").localeCompare(String(b.delivered_at || ""))), ...all.filter(open_).sort((a, b) => (a.delivery.stop || 999) - (b.delivery.stop || 999))]; };
  const lines = [], num = {}, keys = [], cards = [], sums = [];
  const drop = id => ({ ondragover: e => { if (S.dragging) { e.preventDefault(); e.currentTarget.classList.add("over"); } }, ondragleave: e => e.currentTarget.classList.remove("over"),
    ondrop: e => { e.preventDefault(); e.currentTarget.classList.remove("over"); const ids = S.dragging || []; S.dragging = null; S.work.classList.remove("dragging"); if (ids.length) dcDraft(id, ids); } });
  for (const d of home.drivers) {
    const c = driverColor(d.id), planning = drv && drv.id === d.id && planned.length, stops = routeOf(d.id), dim = !!D.focus && D.focus !== d.id, name = d.name.split(" ")[0];
    stops.forEach((o, i) => { num[o.id] = i + 1; });
    if (planning) { const pts = road || (path.length ? [[SHOP_AT.lat, SHOP_AT.lng], ...path] : []); if (pts.length > 1) lines.push({ pts, color: c, draft: !sentAs, dim }); }
    else if (stops.length) { const rd = driverRoad(d.id + "|" + D.day, stops.filter(o => o.recipient && o.recipient.address));
      lines.push({ pts: rd || [[SHOP_AT.lat, SHOP_AT.lng], ...stops.filter(stopAt).map(o => [stopAt(o).lat, stopAt(o).lng])], color: c, dim }); }
    const cnt = stops.length, done = stops.filter(o => o.status === "delivered"), left = stops.filter(open_), failed = left.filter(o => o.problem === "failed");
    const outNow = left.find(o => o.status === "out" && o.problem !== "failed"), nxt = outNow || left.find(o => o.problem !== "failed");
    const soon = o => o.delivery && o.delivery.eta && new Date(o.delivery.eta).getTime() > Date.now() - 5 * 60000 ? ", about " + fmtTime(o.delivery.eta) : "";
    const lastAt = done.length ? done[done.length - 1].delivered_at : null;
    const text = !cnt ? "" : outNow ? `Stop ${stops.indexOf(outNow) + 1} of ${cnt}: on the way to ${firstName(outNow)}${soon(outNow)}`
      : nxt ? (done.length ? `${done.length} of ${cnt} delivered · next: ${firstName(nxt)}${soon(nxt)}` : `Not started · ${cnt} stop${cnt === 1 ? "" : "s"}, first: ${firstName(nxt)}`)
      : (failed.length ? `${done.length} of ${cnt} delivered` : cnt === 1 ? "Delivered" : `All ${cnt} delivered`) + (lastAt ? ` · last at ${fmtTime(lastAt)}` : "");
    const late = left.map(o => lateFor(o) && `${firstName(o)}: ${lateFor(o)}`).find(Boolean);
    const warn = [failed.length && `${failed.length} could not be delivered (${failed.map(firstName).join(", ")})`, late].filter(Boolean).join(" · ");
    const goTo = nxt || failed[0] || stops[cnt - 1];
    if (cnt || planning) keys.push(el("span", {}, el("i", { class: "ln" + (planning && !sentAs ? " draft" : ""), style: "--c:" + c }), planning && !sentAs ? `${name}: draft, not sent` : name));
    sums.push(cnt ? `${name} ${done.length}/${cnt}` : null);
    // where he is: the owner alone is given positions; said plainly when there is none or it is old
    const say = isOwner() ? geoSay(GEO.rows.find(g => g.id === d.id)) : null, mins = d.pos ? Math.round((Date.now() - new Date(d.pos.at)) / 60000) : null;
    const seen = !isOwner() ? null : !d.pos ? (cnt ? "No location from his phone" : null) : mins < 2 ? "Here right now" : mins < 20 ? `Seen ${mins} minutes ago (${fmtTime(d.pos.at)})` : `Last seen ${fmtTime(d.pos.at)}: too old to show as live`;
    const day_ = d.day || {};
    cards.push(el("div", { class: "dcd" + (warn ? " w" : "") + (D.focus === d.id ? " on" : ""), ...drop(d.id) },
      el("div", { class: "dcd-top" }, el("i", { class: "dp-dot", style: "background:" + c }), el("b", {}, d.name), !cnt && el("span", { class: "dcd-n" }, "no stops this day"),
        el("span", { class: "grow" }),
        cnt > 0 && el("button", { class: "btn s q", type: "button", "aria-pressed": String(D.focus === d.id), title: D.focus === d.id ? "Show every route again" : `Show only ${name}'s route on the map`, onclick: () => { D.focus = D.focus === d.id ? "" : d.id; D.fit++; if (!wide) D.tab = "map"; S.update(); } }, D.focus === d.id ? "Show all" : "On map"),
        el("button", { class: "btn s " + (D.sel.size ? "p" : "q"), type: "button", disabled: busy, title: `Open ${name}'s route as a draft: add, remove or reorder stops, then send it`, onclick: () => dcDraft(d.id, D.sel.size ? [...D.sel] : null) }, D.sel.size ? `Add ${D.sel.size} selected` : cnt ? "Edit route" : "Plan a route")),
      cnt > 0 && el("button", { class: "dcd-go", type: "button", "aria-label": `${d.name}: ${text}. Open that order`, onclick: () => openOrder(goTo.id) }, el("span", {}, text),
        el("span", { class: "dp-bar", "aria-hidden": "true" }, stops.map(o => el("i", { class: o.status === "delivered" ? "done" : o.problem === "failed" ? "bad" : o === outNow ? "now" : "", style: o === outNow ? "background:" + c : null })))),
      warn && el("small", { class: "rt-late" }, warn),
      seen && el("small", { class: "dcd-geo" + (d.pos && !freshPos(d) ? " old" : "") }, seen, d.pos && el("a", { href: `https://www.google.com/maps/search/?api=1&query=${d.pos.lat},${d.pos.lng}`, target: "_blank", rel: "noopener noreferrer" }, "Google Maps")),
      say && el("small", { class: "dcd-geo" + (say.bad ? " rt-late" : "") }, say.text),
      isOwner() && (day_.miles > 0 || (day_.first && day_.last && day_.last !== day_.first)) && D.day === "today" && el("small", { class: "dcd-geo" }, [day_.miles > 0 ? `about ${day_.miles} miles today` : "", day_.first && day_.last && day_.last !== day_.first ? `on the road ${fmtTime(day_.first)} to ${fmtTime(day_.last)}` : ""].filter(Boolean).join(" · ")),
      el("small", { class: "dcd-drop", "aria-hidden": "true" }, `Drop here to draft a route for ${name}`)));
  }
  const bq = xs.filter(o => o.delivery && o.delivery.provider === "burq"), bqOut = bq.filter(o => burqLive(o) && open_(o));
  if (bq.length) { cards.push(el("div", { class: "dcd bq" }, el("div", { class: "dcd-top" }, el("i", { class: "dp-dot", style: "background:#2a78d6" }), el("b", {}, "Burq couriers")),
      el("small", { class: "dcd-geo" }, `${bqOut.length} booked or on the way · ${bq.filter(o => o.status === "delivered").length} delivered`),
    bqOut.map(o => el("button", { class: "dcd-go", type: "button", onclick: () => openOrder(o.id) }, el("span", {}, `${firstName(o)}: ${dlvState(o)[0].replace(/^Burq: /, "")}`)))));
    sums.push(`Burq ${bqOut.length}`); }
  S.drvHead.setAttribute("aria-expanded", String(D.drv)); S.drv.classList.toggle("shut", !D.drv);
  S.drvSum.textContent = sums.filter(Boolean).join(" · ") || "nobody has stops yet";
  S.drvBody.hidden = wide && !D.drv;
  S.drvBody.replaceChildren(...cards, !home.drivers.length && el("p", { class: "sub" }, "No drivers yet. Add one under Team."),
    el("small", { class: "sub dcd-foot" }, isOwner() ? "Only you see where a driver is. A driver is followed while he has stops left and the BT Driver app is sharing." : "Where a driver is right now is shown to the owner only."));
  // ---- the map
  const showMap = wide ? mode === "dispatch" : D.tab === "map";
  const ring = o => ownDriver(o) ? driverColor(ownDriver(o)) : burqLive(o) ? "#2a78d6" : "#4F5E57";
  const pinNo = o => planned.length && n(o.id) ? n(o.id) : num[o.id];
  const pinName = o => { const k = pinNo(o), by = open_(o) && deadline(o); return (k ? k + " · " : "") + firstName(o) + (by ? " · by " + hourName(by) : ""); };
  const shown = new Set(rows.map(o => o.id)), faded = o => (D.focus && ownDriver(o) !== D.focus && !(planned.includes(o.id))) || ((D.f || q) && !shown.has(o.id));
  const stopsOn = xs.filter(o => o.recipient && o.recipient.lat), noPin = live.filter(o => !stopAt(o));
  // many stops: a pin carries only its stop number, and its name when pointed at or selected (names would bury the map)
  const crowded = stopsOn.length > 8, short = o => crowded ? { short: pinNo(o) ? String(pinNo(o)) : "" } : {};
  const pts = [...stopsOn.filter(o => o.status === "delivered").map(o => ({ id: o.id, lat: o.recipient.lat, lng: o.recipient.lng, label: pinName(o), ...short(o), cls: "done", dim: faded(o), sel: D.hot === o.id })),
    ...stopsOn.filter(open_).map(o => ({ id: o.id, lat: o.recipient.lat, lng: o.recipient.lng, label: pinName(o), ...short(o), cls: "stop", color: ring(o), dim: faded(o), sel: D.hot === o.id,
      mark: trouble.has(o.id) ? "warn" : deadline(o) ? "timed" : "" })), ...livePoints()];
  const want = pts.filter(p => p.id ? !p.dim : !D.focus);
  S.fullBtn.textContent = D.full ? "Back to the queue" : "Full screen"; S.fullBtn.title = D.full ? "Show the queue and the drivers again (Esc)" : "Let the map fill the whole window";
  const hot = D.hot && xs.find(o => o.id === D.hot);
  S.info.replaceChildren(...(D.focus && home.drivers.find(d => d.id === D.focus) ? [el("span", {}, `Showing ${home.drivers.find(d => d.id === D.focus).name.split(" ")[0]}'s route`), B("Show all", () => { D.focus = ""; D.fit++; S.update(); }, "s q")]
    : hot ? [el("span", {}, el("b", {}, who(hot) || ordNo(hot.order)), " · " + dlvState(hot)[0]), B("Open", () => openOrder(hot.id), "s p"), B("✕", () => { D.hot = ""; S.update(); }, "s q", { "aria-label": "Clear the selection", title: "Clear the selection" })] : []));
  S.info.hidden = !S.info.childNodes.length;
  S.key.replaceChildren(...keys, el("span", {}, el("i", { class: "pin" }), "No driver"), el("span", { title: "A stop promised by a time. Its label says by when." }, el("i", { class: "pin timed" }), "Timed"), el("span", {}, el("i", { class: "pin warn" }, "!"), "Late or failed"),
    el("span", {}, el("i", { class: "pin done" }, "✓"), "Delivered"), el("span", {}, el("i", { class: "pin b" }), "Burq"),
    noPin.length > 0 && !wide && el("button", { class: "dc-nomap", type: "button", onclick: () => { D.f = "a:nomap"; D.tab = "queue"; S.update(); } }, `${noPin.length} address${noPin.length === 1 ? " is" : "es are"} not on the map`));
  if (showMap) drawMap(S.map, pts, lines, { pad: 70, maxZoom: 13, pick: id => S.pick(id), fitKey: [D.day, D.got, D.fit, mode, wide ? "" : D.tab, D.full].join("|"), fit: want.length ? want : null });
} };
addEventListener("keydown", e => { if (e.key === "Escape" && D.full && route.view === "deliveries" && !route.order && !document.querySelector(".modal,.lightbox")) { D.full = false; views.deliveries.update(); } });

// "Burq it": ask the shop PC for Burq's price, show it, book on one confirm. Nothing is booked without that confirm.
// One question before anything is asked of Burq (owner, 2026-12-01): since the cheapest courier up to $18 is booked
// by itself, a slip of the finger on "Burq it" would otherwise book a real courier. Says who and where it goes.
// ---- The note the courier gets (owner 2026-12-05: "show me exactly what you will put in the dropoff notes ... allow me
// to make edits to both fields right here as I hit confirm"). The suggestion follows the owner's rules of 2026-11-29,
// the same ones as dropoff_note() in loop/burq.py (which stays as the fallback for a request that carries no note):
// short; never a "deliver by" time; a home = ring or knock, a hospital / funeral home / business = the front desk;
// up to two of the customer's own remarks; "keep upright". What is confirmed here is what Burq gets, word for word.
const BQ_HOSPITAL = /hospital|medical cent|med\.? ?ctr|medstar|sinai|hopkins|st\.? agnes|st\.? joseph|gbmc|\bicu\b|nurs(?:ing|es)|rehab|hospice|assisted living|senior living|care cent|health cent|clinic|patient/i;
const BQ_FUNERAL = /funeral|mortuary|memorial home|cremation|cemetery|chapel|viewing|wake\b/i;
const BQ_BUSINESS = /\b(llc|inc|corp|office|suite|ste|school|academy|university|college|salon|spa|restaurant|bank|hotel|church|temple|dept|department|company|studio|store|shop|daycare|law|dental|realty|agency)\b/i;
const BQ_UNIT = /\b(?:apt|apartment|unit|ste|suite)\b\.?\s*#?\s*([A-Za-z0-9-]{1,6})\b|#\s*([A-Za-z0-9-]{1,6})\b/i;
const BQ_ROOM = /\b(?:room|rm|bed|floor|fl|ward)\b\.?\s*#?\s*([A-Za-z0-9-]{1,6})\b/i;
const BQ_TIMEY = /\b(by|before|after|until|no later|between|at|around)\s+\d|\d\s?(am|pm)\b|asap|deliver(?:ed|y)? (?:by|before|time)|same day|funeral (?:is|starts)|service (?:is|starts)|viewing (?:is|starts)/i;
const BQ_NOISE = /text ok|txt ok|no text|banner|card (?:message|says)|please call (?:the )?(?:shop|store|us)|fill to value|our order|order ?#|http|www\.|reject|proof of delivery|substitut|price includes|design notes|similar|message on (?:the )?tail/i;
const BQ_MAX = 270, BQ_UNIT_MAX = 12;
function burqSaid(o) { const ex = (o.detail && o.detail.extras) || {}; return [o.instructions, ex.Notes, ex["Delivery instructions"]].filter(Boolean).join(" "); }
function burqName(o) { return String((o.recipient && o.recipient.name) || "").split(/\s+/).filter(Boolean).join(" "); }
function burqKind(o) { const w = `${burqName(o)} ${(o.recipient && o.recipient.address) || ""} ${burqSaid(o)}`; return BQ_HOSPITAL.test(w) ? "hospital" : BQ_FUNERAL.test(w) ? "funeral" : BQ_BUSINESS.test(w) ? "business" : "home"; }
// the room (a hospital) or the apartment / suite number found on the order: "" when there is none
function burqUnit(o) {
  const said = burqSaid(o), m = burqKind(o) === "hospital" ? BQ_ROOM.exec(said) : BQ_UNIT.exec(`${(o.recipient && o.recipient.address) || ""} ${said}`);
  return m ? (m[1] || m[2] || "") : "";
}
function burqNote(o, unit) {
  const name = burqName(o), first = name ? name.split(" ")[0] : "the recipient", kind = burqKind(o), said = burqSaid(o);
  let note = kind === "hospital" ? `Hospital: leave at the front desk for ${name || "the patient"}` + (unit ? `, room ${unit}` : "") + ". Take a picture."
    : kind === "funeral" ? `Funeral home: hand to staff or leave at the front office, for ${name || "the family"}. Take a picture.`
    : kind === "business" ? `Business: leave with the front desk for ${name || "the recipient"}` + (unit ? `, suite ${unit}` : "") + ". Take a picture."
    : (unit ? `Apt ${unit}. ` : "") + `Ring or knock for ${first}. If no answer, leave at the front door and take a picture.`;
  const keep = [];      // what the customer asked for, minus deadlines and shop-only remarks
  for (let part of said.replace(/(\w\w[.!?;])\s+/g, "$1\n").split(/[\n\r]+/)) {
    part = part.split(/\s+/).filter(Boolean).join(" ").replace(/^[ \-.;]+|[ \-.;]+$/g, "");
    const told = kind === "hospital" && unit && BQ_ROOM.test(part) && BQ_HOSPITAL.test(part);      // "Sinai Hospital room 412": already in the first line
    if (part.length >= 6 && part.length <= 110 && !told && !BQ_TIMEY.test(part) && !BQ_NOISE.test(part) && !note.toLowerCase().includes(part.toLowerCase())) keep.push(part);
  }
  if (keep.length) note += " Note: " + keep.slice(0, 2).join(". ") + ".";
  return (note + " Fresh flowers: keep upright.").slice(0, BQ_MAX);
}
// Other places a courier may collect from (owner 2026-12-25: some orders leave from another address). The list lives
// in the database (dash_burq_pickups), never in this file; the shop itself is always the first choice.
const BQ_SHOP = "1724 Woodlawn Dr #24, Gwynn Oak";
let bqPlaces = null;
async function burqPlaces() {
  if (bqPlaces && Date.now() - bqPlaces.at < 600000) return bqPlaces.list;
  try { const v = await call("dash_burq_pickups", {}); bqPlaces = { at: Date.now(), list: Array.isArray(v) ? v.filter(p => p && /^[a-z0-9]{1,3}$/.test(p.id || "") && p.address) : [] }; }
  catch (e) { return []; }      // an older database, or no answer: the shop only, as before
  return bqPlaces.list;
}
async function burqAsk(o) {
  let full = detail && detail.id === o.id ? detail : o.detail && o.recipient ? o : null;
  if (!full) { try { full = await call("dash_order", { p_order: o.id }); } catch (e) { return toast(e.message, true); } }      // a card on the board carries no address: read the order
  const r = full.recipient || {}, kind = burqKind(full), st = { unit: burqUnit(full), own: false, yes: false, from: "" };
  const places = await burqPlaces(), place = () => places.find(p => p.id === st.from) || null;
  st.note = burqNote(full, st.unit);
  const what = kind === "hospital" ? "Room number" : "Apt, unit or suite number";
  const ta = el("textarea", { class: "in", id: "bq-note", rows: 5, maxlength: BQ_MAX, "aria-label": "Note for the courier", oninput: e => { st.note = e.target.value; st.own = true; paint(); } }, st.note);
  const un = el("input", { class: "in", id: "bq-unit", type: "text", maxlength: BQ_UNIT_MAX, autocomplete: "off", value: st.unit, placeholder: "none", style: "max-width:170px", "aria-label": what,
    oninput: e => { st.unit = e.target.value.replace(/[|\[\]]/g, "").trim(); if (!st.own) { st.note = burqNote(full, st.unit); ta.value = st.note; } paint(); } });
  const count = el("small", { class: "sub" }), hint = el("small", { class: "sub" }), warn = el("small", { class: "rt-late" });
  const again = el("button", { class: "lnk", type: "button", onclick: () => { st.own = false; st.note = burqNote(full, st.unit); ta.value = st.note; paint(); } }, "Use the suggested note again");
  const yes = B("Yes, Burq it", () => { st.yes = true; m.remove(); }, "p", { id: "bq-yes" });
  const fromSay = el("small", { id: "bq-fromsay" });
  const fromBtns = [["", "The shop"], ...places.map(p => [p.id, p.label])].map(([id, t]) => el("button", { class: "chip", type: "button", "data-from": id || "shop", "aria-pressed": "false", onclick: () => { st.from = id; paint(); } }, t));
  function paint() {
    const pl = place();
    for (const b of fromBtns) b.setAttribute("aria-pressed", String((b.dataset.from === "shop" ? "" : b.dataset.from) === st.from));
    fromSay.textContent = pl ? `The courier collects the flowers at ${pl.address.replace(/, USA$/, "")}${pl.name ? " (" + pl.name + ")" : ""}, NOT at the shop.` : `The courier collects at the shop: ${BQ_SHOP}.`;
    fromSay.className = pl ? "rt-late" : "sub";
    yes.textContent = pl ? `Yes, Burq it from ${pl.label}` : "Yes, Burq it";
    count.textContent = `${st.note.length} of ${BQ_MAX} letters`; again.hidden = !st.own; yes.disabled = !st.note.trim();
    hint.textContent = st.unit ? `Goes into Burq's own apt / unit box as "${st.unit}".` : kind === "hospital" ? "No room number was found on this order. Add it if you know it." : "None found on this order. Leave it empty for a house.";
    hint.className = !st.unit && kind === "hospital" ? "rt-late" : "sub";
    warn.textContent = st.own && st.unit && !st.note.toLowerCase().includes(st.unit.toLowerCase()) ? `Your note does not mention "${st.unit}". The courier still sees it in Burq's apt / unit box.` : "";
  }
  let m;
  const ok = await new Promise(done => {
    m = modal("Send to Burq",
      el("p", { style: "margin:0 0 10px" }, el("b", {}, label(o)), el("br"), [r.address, r.city, r.state, r.zip].filter(Boolean).join(", ") || "No address on this order"),
      el("div", { class: "bqbox" },
        places.length ? [el("label", { id: "bq-fromlbl" }, "Pick up from"), el("div", { class: "chips", id: "bq-from", role: "group", "aria-labelledby": "bq-fromlbl" }, fromBtns), fromSay] : null,
        el("label", { for: "bq-unit" }, what), un, hint,
        el("label", { for: "bq-note" }, "Note for the courier: exactly what Burq gets"), ta, el("div", { class: "acts" }, count, again), warn),
      el("p", { class: "sub", style: "margin:12px 0 0" }, "The cheapest courier is booked by itself if it costs $18 or less, and Burq charges the shop. Over $18 you see the prices first and choose."),
      el("div", { class: "acts", style: "margin-top:14px" }, yes, B("No, go back", () => m.remove(), "q")));
    m.onclose = () => done(st.yes);      // closed with Escape or a tap outside = no
    paint();
  });
  if (ok) act(o, "burq_quote", { note: `[[unit=${st.unit.slice(0, BQ_UNIT_MAX)}${place() ? "|from=" + st.from : ""}]]` + st.note.trim().slice(0, BQ_MAX) }, true);      // the shop PC (loop/burq.py confirmed()) sends exactly this
}
// Owner / staff take a delivery back from a shop driver (2026-12-01: the owner tapped "Take this delivery" and then
// "Start delivery" in the driver app as a test and could not put it back from here). Not on its way yet: the driver
// is simply removed. Already marked on its way: that step is undone first (which also cancels an "on its way"
// message that has not gone out), then the driver is removed. The order waits for a driver again.
async function takeBack(o) {
  const who_ = ((o.delivery && o.delivery.driver) || "the driver").split(" ")[0], out = o.status === "out";
  if (!await ask(`Take ${label(o)} back from ${who_}?

` + (out ? "It is marked on its way. That step is undone, an \"on its way\" message that has not gone out yet is cancelled, and the order waits for a driver again."
    : "The order waits for a driver again."), "Yes, take it back")) return;
  if (out) { await act(o, "undo"); const now = home.orders.find(x => x.id === o.id); if (now && now.status === "out") return; }      // the undo was refused: leave it
  await act(o, "unassign", {}, true);
  toast(`${label(o)} is back with the shop, waiting for a driver.`);
}
// A shop driver has this stop (not a Burq courier), and it is not finished.
const shopHas = o => !!(o.delivery && o.delivery.provider === "own" && o.delivery.driver_id) && o.status !== "delivered" && o.status !== "cancelled";
// Hand a stop to another shop driver (Deliveries screen). A stop already marked on its way goes back to "ready"
// first, which also cancels an "on its way" message that has not gone out yet.
async function giveTo(o, id) {
  const to = home.drivers.find(x => x.id === id), from = ((o.delivery && o.delivery.driver) || "the driver").split(" ")[0], out = o.status === "out";
  if (!to) return;
  const name = to.name.split(" ")[0];
  if (!await ask(`Give ${label(o)} to ${name} instead of ${from}?` + (out ? `

It is marked on its way. That step is undone, an "on its way" message that has not gone out yet is cancelled, and ${name} starts it again in the driver app.` : ""), "Yes, give it to " + name)) { show(); return; }
  if (out) { await act(o, "undo"); const now = home.orders.find(x => x.id === o.id); if (now && now.status === "out") return; }      // the undo was refused: leave it
  await act(o, "assign", { driver_id: id }, true);
  toast(`${label(o)} is with ${name} now.`);
}
const givePick = o => el("select", { class: "in", "aria-label": "Give " + ordNo(o.order) + " to another driver", disabled: busy, onclick: e => e.stopPropagation(), onchange: e => e.target.value && giveTo(o, e.target.value) },
  el("option", { value: "" }, "Give it to another driver"), home.drivers.filter(x => x.id !== o.delivery.driver_id).map(x => el("option", { value: x.id }, x.name)));
function burqLine(o, compact) {
  const b = o.burq, test = b && b.test ? el("span", { class: "tag w", title: "Test mode: no courier is booked and nothing is charged." }, "TEST") : null;
  if (!b || b.state === "failed" || (b.state === "booked" && b.test)) return el("span", { class: "acts" },
    B("Burq it", () => burqAsk(o), compact ? "s" : "", { title: "Books the cheapest courier by itself when it costs $18 or less. Over $18 it shows the prices and waits for your OK." }), b && b.state === "failed" && el("small", { class: "tag b" }, b.error || "Burq request failed"),
    b && b.state === "booked" && el("small", { class: "sub" }, "Test booking worked. No courier was booked."));
  if (b.state === "quote_wanted") return el("span", { class: "acts" }, el("small", {}, "Finding the cheapest courier…"), B("Cancel", () => act(o, "burq_cancel", {}, true), "q s"));
  if (b.state === "book_wanted") return el("small", {}, "Booking the courier…");
  if (b.state === "booked") { const k = b.quote || {};
    return el("small", {}, "Burq courier booked" + (k.provider ? `: ${k.provider}, ${money(k.fee)}` : "") + (k.auto ? " (the cheapest, booked by itself)" : "") + (k.from ? `. Collected at ${k.from}, not at the shop` : "") + "."); }
  const q = b.quote || {}, opts = q.options && q.options.length ? q.options : [q];      // up to three couriers, cheapest first
  if (compact) return el("span", { class: "acts" }, test, el("b", {}, (opts.length > 1 ? "Burq from " : "Burq: ") + money(opts[0].fee)), B(opts.length > 1 ? `Choose (${opts.length} prices)` : "See price", () => openOrder(o.id), "p s"),
    B("Cancel", () => act(o, "burq_cancel", {}, true), "q s"));
  const book = x => async () => await ask(`Book ${x.provider || "a Burq courier"} for ${label(o)} at ${money(x.fee)}?`
      + (q.from ? `\n\nPick up from: ${q.from} (${String(q.from_address || "").replace(/, USA$/, "")}), not the shop.` : "")
      + (q.note ? `\n\nNote for the courier: "${q.note}"` + (q.unit ? `\nApt / room: ${q.unit}` : "") + (q.hold ? "\n(To change the note, cancel these prices and press Burq it.)" : "") : "") + (b.test ? "\n\nTEST MODE: no courier is booked, nothing is charged." : "\n\nThis books a real courier and Burq will charge the shop."), "Book it")
    && act(o, "burq_book", { job: b.id, quote: x.quote_id }, true);
  return el("div", { class: "burq3" }, el("div", { class: "acts" }, test, el("b", {}, q.over ? `Over $${q.over}: your OK is needed. Cheapest first` : q.hold ? "Burq prices, nothing booked. Cheapest first" : "Burq prices, cheapest first"), B("Cancel", () => act(o, "burq_cancel", {}, true), "q s")),
    q.from && el("small", { class: "rt-late", id: "bq-fromline" }, `The courier collects at ${q.from}, not at the shop.`),
    opts.map((x, i) => el("div", { class: "row" }, el("b", {}, money(x.fee)), el("span", { class: "grow" }, [x.provider, x.dropoff_eta && "there by about " + fmtTime(x.dropoff_eta)].filter(Boolean).join(" · ")),
      B("Book this one", book(x), i ? "s" : "p s"))));
}

// ------------------------------------------------------------------------------------------ the order panel
const feedLine = id => JSON.stringify((home && home.orders.find(o => o.id === id)) || null);
// ---- Adding photos fast (owner 2026-12-12: an arrangement photo took about 5 seconds from an iPhone).
// A picked photo shows in the popup at once (tile "Sending…") and is sent in the background, three at a time
// (a video goes alone). When the database has filed it, the tile becomes the real one from the picture already on
// this device; the order and the board are re-read afterwards without anybody waiting for them.
const sending = [];
let sendSeq = 0;
function sendingTile(it) {
  it.bar = el("i", { style: `width:${Math.round((it.pct || 0) * 100)}%` });
  return el("div", { class: "tile sending", role: "status", "aria-label": it.video ? "Sending this video" : "Sending this photo" },
    it.url ? el("img", { src: it.url, alt: "" }) : null,
    el("span", { class: "tag " + it.kind }, it.kind === "bloom" ? "Arrangement" : it.kind === "proof" ? "Proof" : "Other"),
    el("span", { class: "badge" }, "Sending…"), el("div", { class: "bar2" }, it.bar));
}
async function sendFiles(orderId, files, kind) {
  const items = files.map(f => ({ n: ++sendSeq, order: orderId, kind, f, video: (f.type || "").startsWith("video/"), url: "", pct: 0, bar: null }));
  const open = () => route.order === orderId && detail && detail.id === orderId, redraw = () => { if (open()) drawer(); };
  sending.push(...items); redraw();
  let next = 0, ok = 0;
  const one = async it => {
    try {
      const list = await uploadMedia(orderId, it.f, kind, "", p => { it.pct = p; if (it.bar) it.bar.style.width = Math.round(p * 100) + "%"; }, u => { it.url = u; redraw(); });
      ok++;
      // answers can come back out of turn when several go at once: never swap a fuller list for an older one
      if (detail && detail.id === orderId && Array.isArray(list) && list.length >= (detail.media_list || []).length) detail.media_list = list;
    } catch (e) { toast(`${it.f.name || "File"}: ${e.message}`, true); }
    sending.splice(sending.indexOf(it), 1); redraw();
  };
  const lane = async () => { while (next < items.length) await one(items[next++]); };
  await Promise.all(Array.from({ length: items.some(x => x.video) ? 1 : Math.min(3, items.length) }, lane));
  if (!ok) return;
  toast(ok > 1 ? `${ok} files added` : "File added");
  Promise.all([open() ? loadDetail() : null, refresh()]).then(show).catch(() => {});      // status, history, the board: in the background
}
async function loadDetail() {
  if (!route.order) return;
  const d = await call("dash_order", { p_order: route.order });
  // 058: a Shopify order cancelled in Bloom Desk: is Shopify cancelled too, waiting, or did Shopify refuse?
  if (d.status === "cancelled" && d.source === "shopify" && (d.events || []).some(e => e.type === "order.cancelled" && e.source === "staff")) {
    try { d.cx = await call("dash_cancel_info", { p_order: d.id }); } catch (e) { d.cx = null; }
  }
  // 059: its delivery details were changed in Bloom Desk: is that change still in force, and has Shopify got it?
  // 060: the same for its day (ed = the address change, edw = the day change)
  if ((d.events || []).some(e => e.type === "order.edited")) {
    try { const r = await call("dash_edit_info", { p_order: d.id, p_all: true }) || {}; d.ed = r.to || null; d.edw = r.when || null; d.edm = r.more || null; } catch (e) { d.ed = d.edw = d.edm = null; }
  }
  if (route.order === d.id) { detail = d; detail.readAt = Date.now(); detail.line = feedLine(d.id); }
}
// Every read of an order is written to the activity log, so the open popup is not re-read with every 15-second refresh:
// only when its line in the feed changed (status, driver, Burq, files...) or a minute has passed (notes from others).
const detailStale = () => !detail || detail.id !== route.order || detail.line !== feedLine(route.order) || Date.now() - detail.readAt > 60000;
// ---- Wire orders: the wire service's messages (Bloomnet / FTD / Teleflora), and ours to them (owner 2026-11-30).
// Hana holds them; the shop PC (loop/hana_wire.py) copies them here every minute and sends what is asked here, by
// making the same call Hana's own "Request $$$ / ANS / ASK / REJECT" buttons make. Nothing here reaches a customer.
const WIRE_KINDS = [["request", "Request $$$"], ["ans", "Answer"], ["ask", "Ask"], ["reject", "Reject"]];
const WIRE_NAME = { request: "Request $$$", ans: "Answer", ask: "Ask", reject: "Reject", dlcf: "Delivery confirmation" };
const wire = { id: null, data: null, sig: "", kind: null, text: "", amount: "", busy: false };
const wireSig = id => JSON.stringify((home.orders.find(x => x.id === id) || {}).wire || null);
async function loadWire(id) {
  wire.id = id; wire.sig = wireSig(id);
  try {
    const d = await call("dash_wire", { p_order: id });
    if (wire.id !== id) return;
    wire.data = d;
    if (d.msgs.some(m => m.dir === "in" && !m.seen)) call("dash_wire_seen", { p_order: id }).then(() => refresh()).catch(() => {});      // read now
    if (route.order === id) drawer();
  } catch (e) { wire.data = { error: e.message, msgs: [], jobs: [], defaults: {} }; if (route.order === id) drawer(); }
}
function wirePick(kind, o, amount, text) {
  const d = (wire.data && wire.data.defaults) || {};
  wire.kind = kind; wire.amount = amount > 0 ? String(amount) : "";
  if (kind === "dlcf") {      // delivered when, and left with whom (the driver's own choice at the door)
    const ev = (o.events || []).slice().reverse().find(e => /delivery\.completed/.test(e.type || "") && e.note), left = ev && /Left with: ([^(]+)/.exec(ev.note);
    wire.text = `Delivered ${fmtStamp(o.delivered_at)}.` + (left ? ` Left with: ${left[1].trim().toLowerCase()}.` : "") + " Thank you.";
  } else wire.text = text || d[kind] || (kind === "request" ? "Thank You For Your Order. But We Are Unable To Fill This Order At This Price. Can You Please Provide $0.00 Additional Funds? Thank You" : "");
  if (kind === "request" && amount > 0) wire.text = wire.text.replace(/\$\s*[\d.,]*\d/, "$" + Number(amount).toFixed(2));
  drawer();
}
// Owner only: is this wire order worth filling at this price? The order's value, what the shop keeps after the wire
// service's split, and the shop's OWN delivery price for that distance against the delivery money that was sent.
// A wire service can change an order's price after it came in ("... Your New Price: 95.00"). Hana's order total keeps
// the first figure, so the popup reads the newest such message and uses that as the order's total. null = no change.
// Hana sends some names with web codes in them ("baby&apos;s breath"): shown as plain text.
const plain = s => String(s == null ? "" : s).replace(/&apos;|&#0*39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
function wirePrice(o) {
  if (o.channel !== "wire" || isAgain(o)) return null;
  const hit = wire.id === o.id && wire.data ? (wire.data.msgs || []).filter(m => m.dir === "in").map(m => ({ m, x: /new\s+price\s*:?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(m.body || "") })).filter(y => y.x).pop() : null;
  const said = hit ? Number(hit.x[1].replace(/,/g, "")) : 0, tot = Number(o.total) || 0;
  // 062: the database puts the wire service's new price on the order itself (so "Sold today", the lists and Reports
  // count it); the price the order came in at stays in the order's own money figures.
  const first = Number(((o.detail || {}).money || {}).total) || 0;
  if (first > 0 && Math.abs(tot - first) > 0.004 && (!said || Math.abs(said - tot) < 0.005)) return { now: tot, was: first, at: hit ? hit.m.at : null };
  return said > 0 && Math.abs(said - tot) > 0.004 ? { now: said, was: tot, at: hit.m.at } : null;
}
function wireCheck(o, d, np) {
  if (d.keep_pct == null) return null;
  const m = (o.detail && o.detail.money) || {}, flowers = Number(m.product) || 0, dlv = Number(m.delivery) || 0, value = np ? np.now : flowers + dlv || Number(o.total) || 0, raise = np ? Math.max(0, np.now - np.was) : 0;
  if (!(value > 0)) return null;
  const at = stopAt(o), miles = at ? milesBetween(SHOP_AT, at) : null, band = miles != null && Array.isArray(d.fees) ? d.fees.find(f => miles <= Number(f[0])) : null;
  const fee = band ? Number(band[1]) : null, more = fee != null ? Math.max(0, Math.ceil(fee - dlv - raise)) : 0;
  const pct = wire.keepEdit ? el("span", { class: "acts" }, el("input", { class: "in", id: "wire-keep", type: "number", min: "40", max: "100", step: "0.5", value: d.keep_pct, style: "max-width:90px", "aria-label": "Percent of a wire order the shop keeps" }),
      el("button", { class: "btn s p", type: "button", onclick: async () => { try { const r = await call("dash_wire_keep", { p_pct: Number(document.getElementById("wire-keep").value) }); d.keep_pct = r.keep_pct; wire.keepEdit = false; drawer(); } catch (e) { toast(e.message, true); } } }, "Save"))
    : el("button", { class: "lnk", type: "button", onclick: () => { wire.keepEdit = true; drawer(); } }, "change the " + d.keep_pct + "%");
  return el("div", { class: "wcheck" }, el("b", {}, "Price check"),
    el("span", {}, `Order value ${money(value)}` + (np ? ` (the wire service changed it; it came in at ${money(np.was)})` : flowers && dlv ? ` (flowers ${money(flowers)} + delivery ${money(dlv)})` : "") + `. After the wire service's share you keep about ${money(value * d.keep_pct / 100)} (${d.keep_pct}%). `, pct),
    miles == null ? el("span", {}, "No map point for this address yet, so the distance cannot be checked.")
      : el("span", {}, `${miles.toFixed(1)} miles from the shop. ` + (fee == null ? "That is past your delivery price list." : `Your own delivery price for that is ${money(fee)}; this order came with ${money(dlv)} for delivery` + (raise > 0 ? `, and the wire service has added ${money(raise)} since.` : "."))
          + (more > 0 ? ` That is ${money(more)} short.` : fee != null ? " The delivery money covers it." : "")),
    more > 0 && open_(o) && !wireDown(d) && el("div", { class: "acts" }, el("button", { class: "btn s p", type: "button", disabled: wire.busy, onclick: () => wirePick("request", o, more) }, `Ask for ${money(more)} more`)));
}
// "" = wire messages can be sent from here; "signin" = the shop PC lost its Hana sign-in; "off" = it is not checking Hana at all
function wireDown(d) { const stale = d && d.beat && d.beat.at ? (Date.now() - new Date(d.beat.at)) / 60000 : 999; return !d || d.error ? "off" : d.mode === "signin" ? "signin" : d.mode === "off" || stale > 10 ? "off" : ""; }
async function wireSend(o) {
  if (wireDown(wire.data)) return toast("Not sent: the shop PC cannot reach Hana right now. Send it in Hana itself.", true);
  const kind = wire.kind, text = wire.text.trim(), amount = kind === "request" ? Number(wire.amount) : null;
  if (!text) return toast("Type the message first", true);
  if (kind === "request" && !(amount > 0)) return toast("Type the extra amount you are asking for", true);
  const photo = kind === "dlcf" ? ((o.media_list || []).filter(m => m.kind === "proof" && m.type === "photo" && m.state === "ready").pop() || {}).path || null : null;
  const test = wire.data.mode !== "live";
  if (!await ask(`${WIRE_NAME[kind]} for ${label(o)}:\n\n"${text}"\n\n` + (photo ? "The delivery photo goes with it.\n\n" : "")
    + (test ? "Test mode is on: nothing will really be sent. You will see exactly what would go." : "This goes to the wire service now, through Hana. It cannot be taken back."), test ? "Try it (test)" : "Send it")) return;
  wire.busy = true; drawer();
  try { await call("dash_wire_send", { p_order: o.id, p_kind: kind, p_body: text, p_amount: amount, p_photo: photo }); wire.kind = null; wire.text = ""; toast(test ? "Test request made" : "Sending to the wire service…"); await refresh(); await loadWire(o.id); }
  catch (e) { toast("Not sent: " + e.message, true); }
  finally { wire.busy = false; drawer(); }
}
// ---- The driver's chat about ONE order (2026-11-30): what the driver writes in BT Driver for a stop lands here, in
// that order; the shop's answer shows in his app and also goes to his phone as a text from the shop's number.
const dchat = { id: "", sig: "", data: null, text: "", busy: false }, courier = { id: "", sig: "", pts: null };
async function loadDchat(o, body) {
  dchat.id = o.id; dchat.sig = o.id + "|" + (o.chat ? o.chat.n + "/" + o.chat.drv : "0");
  try { const r = await call("dash_order_chat", body ? { p_order: o.id, p_body: body } : { p_order: o.id }); if (dchat.id !== o.id) return r; dchat.data = r; if (route.order === o.id) drawer(); if (o.chat && o.chat.drv) refresh().catch(() => {}); return r; }
  catch (e) { if (body) throw e; dchat.data = { msgs: [], error: e.message }; if (route.order === o.id) drawer(); }
}
function driverChatBox(o) {
  const own = o.delivery && o.delivery.provider === "own", has = o.chat && o.chat.n > 0;
  if (!own && !has) return null;
  if (dchat.id !== o.id) { dchat.data = null; dchat.text = ""; }
  if (dchat.id !== o.id || dchat.sig !== o.id + "|" + (o.chat ? o.chat.n + "/" + o.chat.drv : "0")) loadDchat(o);
  const d = dchat.data, who_ = ((d && d.driver) || (own && o.delivery.driver) || "the driver").split(" ")[0];      // the SHOP driver, also when a courier was booked later
  const send = async () => { const v = dchat.inp.value.trim(); if (!v || dchat.busy) return; dchat.busy = true; drawer();
    try { const r = await loadDchat(o, v); dchat.inp.value = ""; toast(r && r.texted ? `Sent. ${who_} also gets it as a text.` : "Sent"); await refresh(); } catch (e) { toast("Not sent: " + e.message, true); } finally { dchat.busy = false; drawer(); } };
  // the typing box is kept between redraws (the popup redraws itself when the feed changes): typing is never lost
  if (!dchat.inp || dchat.inpFor !== o.id) { dchat.inpFor = o.id; dchat.inp = el("input", { class: "in grow", type: "text", maxlength: 600, placeholder: "Write to the driver…", "aria-label": "Message to the driver about this order",
    onkeydown: e => { if (e.key === "Enter") { e.preventDefault(); dchat.send && dchat.send(); } } }); }
  dchat.send = send;
  return el("section", { class: "sec k k-chat" }, el("h3", {}, el("span", { class: "kic" }, icon("chat", 15)), "Chat with " + who_ + " about this order"),
    !d ? el("small", { class: "sub" }, "Reading…") : d.error ? el("small", { class: "rt-late" }, d.error)
      : d.msgs.length ? el("div", { class: "wms" }, d.msgs.map(m => el("div", { class: "wm " + (m.from === "driver" ? "in" : "out") }, el("b", {}, m.name + (m.from === "driver" ? " (driver)" : "")), el("span", {}, m.body), el("small", {}, fmtStamp(m.at)))))
      : el("small", { class: "sub" }, `Nothing yet. ${who_} can write to you about this delivery from the BT Driver app, and you can write here.`),
    own && open_(o) || has ? el("div", { class: "row" }, dchat.inp, el("button", { class: "btn p", type: "button", disabled: dchat.busy, onclick: send }, "Send")) : null);
}
function wireBox(o) {
  const sec = (title, ...kids) => el("section", { class: "sec k k-wire" }, el("h3", {}, el("span", { class: "kic" }, icon("messages", 15)), title), kids);
  if (wire.id !== o.id || wire.sig !== wireSig(o.id)) { if (wire.id !== o.id) { wire.data = null; wire.kind = null; wire.text = ""; } loadWire(o.id); }
  const d = wire.data;
  if (!d) return sec("Wire service", el("small", { class: "sub" }, "Reading the messages…"));
  const stale = d.beat && d.beat.at ? (Date.now() - new Date(d.beat.at)) / 60000 : 999;
  const down = wireDown(d);
  const state = d.error ? d.error : down === "signin" ? "The shop PC is signed out of Hana, so wire messages cannot be read or sent from here right now. Send this one in Hana itself. To use Bloom Desk for it again: " + WIRE_HOW
    : down ? "The shop PC is not checking Hana right now. Messages here may be out of date, and nothing can be sent from here: send it in Hana itself."
    : d.mode === "test" ? "Test mode: messages are read from Hana, but nothing you send here really goes out yet." : "";
  const lost = j => j.state === "wanted" && Date.now() - new Date(j.at) > 10 * 60000;      // the shop PC never picked it up: it was NOT sent and never will be
  const waiting = d.jobs.some(j => (j.state === "wanted" && !lost(j)) || j.state === "sending");
  const B2 = (label_, fn, cls) => el("button", { class: "btn s " + (cls || "q"), type: "button", disabled: wire.busy || waiting, onclick: fn }, label_);
  const msgs = d.msgs.map(m => el("div", { class: "wm " + m.dir }, el("b", {}, (m.dir === "in" ? "" : "We sent: ") + (m.title || "").trim()), m.body && el("span", {}, m.body),
    el("small", {}, [fmtStamp(m.at), m.total && m.total.trim() && "order value $" + m.total.trim()].filter(Boolean).join(" · "))));
  const jobs = d.jobs.filter(j => j.state !== "sent").slice(-3).map(j => el("div", { class: "wm job " + (lost(j) ? "failed" : j.state) }, el("b", {}, WIRE_NAME[j.kind] + ": " + (lost(j) ? "NOT sent" : j.state === "wanted" || j.state === "sending" ? "sending…" : j.state === "held" ? "not sent (test mode)" : j.state === "failed" ? "NOT sent" : j.state)),
    el("span", {}, lost(j) ? "The shop PC never picked this up (it was signed out of Hana or switched off), so nothing went to the wire service. It will not be sent later." : j.state === "failed" ? j.error : j.state === "held" ? j.answer : j.body), el("small", {}, [j.by, fmtStamp(j.at)].filter(Boolean).join(" · "))));
  const compose = !down && wire.kind && [el("b", {}, WIRE_NAME[wire.kind]),
    wire.kind === "request" && el("label", { class: "row" }, el("span", {}, "Extra amount $"), el("input", { class: "in", type: "number", inputmode: "decimal", min: "0", step: "0.01", style: "max-width:120px", value: wire.amount, "aria-label": "Extra amount in dollars",
      oninput: e => { wire.amount = e.target.value; const n = Number(wire.amount); if (n > 0) { wire.text = wire.text.replace(/\$\s*[\d.,]*\d/, "$" + n.toFixed(2)); const ta = document.getElementById("wire-text"); if (ta) ta.value = wire.text; } } })),
    el("textarea", { class: "in", id: "wire-text", rows: 4, maxlength: 600, "aria-label": "Message to the wire service", oninput: e => { wire.text = e.target.value; } }, wire.text),
    el("div", { class: "acts" }, B2(d.mode === "live" ? "Send to the wire service" : "Try it (test mode)", () => wireSend(o), "p"), B2("Cancel", () => { wire.kind = null; drawer(); }))];
  const hm = d.hana_mark, gotIn = d.msgs.some(m => m.dir === "in");
  return sec("Wire service", state && el("small", { class: "rt-late" }, state), down === "signin" && ON_SHOP_PC && el("div", { class: "acts" }, B("Sign in to Hana now", hanaSignIn, "s p")), isOwner() && !wire.kind && wireCheck(o, d, wirePrice(o)),
    hm && el("small", { class: hm.state === "failed" || hm.state === "missing" ? "rt-late" : "sub" }, (hm.state === "done" ? "Marked delivered in Hana ✓ " : hm.state === "already" ? "Hana already had it as delivered. " : "Not marked delivered in Hana yet: ") + (hm.note || "") + " · " + fmtStamp(hm.at)),
    msgs.length ? el("div", { class: "wms" }, msgs) : el("small", { class: "sub" }, "No messages with the wire service on this order yet."), jobs,
    compose || !down && el("div", { class: "acts" }, open_(o) && gotIn && B2("Accept", () => wirePick("ans", o, 0, "Thank You. We Accept This Order At The New Price And Will Fill It."), "p"),
      open_(o) && WIRE_KINDS.map(([k, t]) => B2(t, () => wirePick(k, o))),
      o.status === "delivered" && B2("Send delivery confirmation", () => wirePick("dlcf", o))));
}
function drawer() {
  const id = route.order || route.customer || "", same = !!id && drawerBox.dataset.open === id, parts = ".drawer .body, .drawer .pcol";
  const tops = same ? [...drawerBox.querySelectorAll(parts)].map(e => e.scrollTop) : [];
  const typing = dchat.inp && document.activeElement === dchat.inp;      // a redraw must not take the cursor out of the chat box
  drawDrawer();
  if (typing && dchat.inp.isConnected) dchat.inp.focus();
  drawerBox.dataset.open = drawerBox.firstChild ? id : "";
  if (same) drawerBox.querySelectorAll(parts).forEach((e, i) => { if (tops[i]) e.scrollTop = tops[i]; });
  const x = drawerBox.querySelector(".x");
  if (!id) drawer.focused = "";
  else if (x && drawer.focused !== id) { drawer.focused = id; x.focus({ preventScroll: true }); }
  // Phones (the popup fills the screen): the page behind must not scroll instead of the popup. Locking the page
  // drops its scroll position, so it is noted when the popup opens and put back when it closes.
  const root = document.documentElement, was = root.classList.contains("locked"), now = !!drawerBox.firstChild;
  if (now && !was) drawer.pageY = scrollY;
  root.classList.toggle("locked", now);
  if (was && !now && PHONE.matches) scrollTo(0, drawer.pageY || 0);
}
function drawDrawer() {
  if (route.customer) return customerDrawer();
  if (!route.order) { drawerBox.replaceChildren(); return; }
  if (!detail || detail.id !== route.order) {
    drawerBox.replaceChildren(el("div", { class: "scrim", onclick: closeDrawer }), el("aside", { class: "drawer" }, el("div", { class: "center" }, "Opening…")));
    loadDetail().then(drawer).catch(e => { toast(e.message, true); closeDrawer(); });
    return;
  }
  const o = detail, x = o.detail || {}, r = o.recipient, c = o.customer, d = o.delivery, step = nextStep(o), rank = ["received", "preparing", "ready", "out", "delivered"].indexOf(o.status);
  const addr = r ? [r.address, r.city, r.state, r.zip].filter(Boolean).join(", ") : "";
  const sec = (title, ...kids) => kids.flat().some(Boolean) ? el("section", { class: "sec" }, el("h3", {}, title), kids) : null;
  const kv = pairs => el("dl", { class: "kv" }, pairs.filter(p => p && p[1] != null && p[1] !== "" && p[1] !== "$0.00").map(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));
  const m = x.money || {};
  if (!drawer.note || drawer.noteFor !== o.id) { drawer.note = el("textarea", { class: "in", placeholder: "Add a note for the team (customers never see notes)", "aria-label": "Note" }); drawer.noteFor = o.id; drawer.bar = el("div"); drawer.open = {}; }
  // The photo a Burq courier took at the door. It is a web address on Burq's storage, not a file of ours, so it was only
  // a small link under Delivery and the owner looked for it under the order's photos (2026-11-29). It now sits there.
  const courierPics = (o.deliveries || []).filter(y => safeUrl(y.proof_url));
  const courierTile = y => el("button", { class: "tile", type: "button", title: "Photo the Burq courier took at delivery", onclick: () => {
    const box = el("div", { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": "Courier's delivery photo", onclick: e => e.target === box && box.remove() },
      el("img", { src: y.proof_url, alt: "Photo the courier took at delivery" }),
      el("div", { class: "bar" }, el("span", {}, ["Taken by the Burq courier", y.driver].filter(Boolean).join(" · ")),
        el("a", { class: "btn", href: y.proof_url, target: "_blank", rel: "noopener noreferrer" }, "Open full size"),
        el("button", { class: "btn", type: "button", onclick: () => box.remove() }, "Close")));
    document.body.append(box);
  } }, el("img", { src: y.proof_url, alt: "" }), el("span", { class: "tag proof" }, "Courier"));
  const delMedia = async (f, why) => {        // delete one photo / video for good, after one question. true = it is gone
    const what = f.type === "video" ? "video" : "photo";
    if (!await ask((why ? why + "\n\n" : "") + `Delete this ${what} for good?\n\nIt leaves this order and the customer's tracking page right away. The shop PC then removes the stored file and its saved copy (within a few minutes, when it is on). This cannot be undone.`, "Yes, delete it")) return false;
    try { o.media_list = await rpc("dash_media_delete", { p_id: f.id }); blobUrls.delete(f.path); drawer(); refresh().then(show).catch(() => {}); toast(what === "video" ? "Video deleted" : "Photo deleted"); return true; }
    catch (e) { toast(e.message, true); return false; }
  };
  const showMedia = async (f, on) => {       // staff decide what the customer sees, whatever the automatic check said
    try { o.media_list = await rpc("dash_media_show", { p_id: f.id, p_show: on }); drawer(); toast(on ? "The customer can see this photo now" : "Hidden from the customer"); return true; }
    catch (e) { toast(e.message, true); return false; }
  };
  const upload = kind => { pick.onchange = () => { const files = [...pick.files]; pick.value = ""; if (files.length) sendFiles(o.id, files, kind); }; pick.click(); };
  const mine = sending.filter(x => x.order === o.id);       // photos picked a moment ago that are still on their way
  const last = o.events.filter(e => STEPS.includes(e.type) || e.type === "step.undone").pop();     // the newest step, or the undo that took it back
  const moves = [rdCan(o) && B([icon("deliveries", 15), " Redeliver"], () => redeliverBox(o), "p", { id: "rd-open", title: "Puts this order back in the queue for a second delivery. It asks first." }), step && B(step[0], () => act(o, step[1]), "p"),
    o.status === "received" && B(o.fulfil === "pickup" ? "Ready for pickup" : "Ready", () => act(o, "ready")),
    o.status === "out" && B("Running late", () => act(o, "delayed"), "d"), o.status === "out" && B("Could not deliver", () => act(o, "problem"), "d"),
    o.status === "out" && d && d.provider === "burq" && B("Mark delivered", () => act(o, "delivered")),
    // a Burq courier was booked but never took it (cancelled, no-show) and the shop drove it: no step button shows while Burq "has" the order
    o.status === "ready" && o.fulfil !== "pickup" && d && d.provider === "burq" && B("We delivered it ourselves", () => act(o, "delivered"), "", { title: "Use this when the Burq courier did not take the order and the shop delivered it. Marks the order delivered." }),
    last && last.type !== "step.undone" && ["staff", "driver"].includes(last.source) && Date.now() - new Date(last.at) < 864e5 && B("Undo: " + EV[last.type], () => act(o, "undo"), "q", { title: "Takes back the last step the team tapped (within 24 hours)." })].filter(Boolean);
  // Cancelled (057). Who, when and why come from the order's history. "Put it back" only for an order cancelled in
  // Bloom Desk that neither Shopify nor Hana cancelled as well (the database refuses it otherwise).
  // 058: a cancel made here can also cancel the order in Shopify, 10 minutes later (o.cx = where that stands). Once
  // Shopify is cancelled there is no way back.
  const cxAll = o.status === "cancelled" ? o.events.slice(o.events.map(e => e.type).lastIndexOf("order.restored") + 1).filter(e => e.type === "order.cancelled") : [];
  const cxStaff = cxAll.filter(e => e.source === "staff").pop(), cxOther = cxAll.find(e => e.source !== "staff");
  const cxEv = cxStaff || cxOther || null, cxSh = cxStaff && o.cx && o.cx.shopify || null;
  const cxHere = !!cxStaff && !cxOther && !(cxSh && cxSh.state === "done");
  const cxSrc = s => s === "shopify" ? "Shopify" : s === "hana" ? "Hana" : SRC[s] || s;
  const cxDue = cxSh && !cxSh.state && o.cx.at ? new Date(new Date(o.cx.at).getTime() + (o.cx.hold_min || 10) * 60000) : null;
  const cxAlso = !cxStaff ? null                                                                     // [sentence, is a warning]
    : cxSh && cxSh.state === "done" || cxOther && cxOther.source === "shopify" ? [`Also cancelled in Shopify, ${fmtStamp(cxSh && cxSh.state === "done" ? cxSh.at : cxOther.at)}. No money was refunded: if it was paid, refund it in Shopify.`, false]
    : cxOther ? [`Also cancelled in ${cxSrc(cxOther.source)}, ${fmtStamp(cxOther.at)}.`, false]
    : cxSh && cxSh.state === "failed" ? [`NOT cancelled in Shopify: ${cxSh.note || "Shopify did not answer"}. Cancel it in Shopify yourself.`, true]
    : cxDue ? [cxDue > Date.now() ? `Shopify is cancelled too at about ${fmtTime(cxDue.toISOString())}. Until then it can be put back.` : "Shopify is being cancelled now: the shop PC does it within a minute or two (it must be on).", false]
    : o.cx && o.source === "shopify" ? ["Still open in Shopify: cancel or refund it there.", false] : null;
  const cxLine = o.status !== "cancelled" ? null : el("div", { class: "cxl" },
    el("span", {}, !cxEv ? "Cancelled" : cxEv.source === "staff" ? `Cancelled in Bloom Desk${cxEv.by ? " by " + cxEv.by : ""}, ${fmtStamp(cxEv.at)}${cxEv.note ? ": " + cxEv.note : ""}`
      : `Cancelled in ${cxSrc(cxEv.source)}, ${fmtStamp(cxEv.at)}`,
      cxAlso && el("small", { class: "cxsh" + (cxAlso[1] ? " bad" : "") }, cxAlso[0])),
    cxHere && B("Put it back", () => putBack(o), "s", { title: "Takes the cancellation back: the order returns to where it was." }));
  const cxBtn = o.status !== "cancelled" && B("Cancel order", () => cancelBox(o), "q s cx", { title: "Cancels this order in Bloom Desk. It asks first." });
  // 061: the rest of the order can be edited (name, picture, link, items, card message, instructions, sympathy)
  const emBtn = emCan(o) && B("Edit details", () => editMoreBox(o), "q s em", { title: "Change the arrangement's name, picture or link, the items, the card message or the instructions. It asks first." });
  const emEdit = part => emCan(o) && B("Edit", () => editMoreBox(o, part), "s q", { title: "Change this. It asks first." });
  const emHas = k => !!(o.edm && (o.edm.parts || []).includes(k));
  const edmLine = o.edm && (o.edm.parts || []).length ? el("small", { class: "edsay", id: "edm-say" },
    `Edited in Bloom Desk${o.edm.by ? " by " + o.edm.by : ""}, ${fmtStamp(o.edm.at)}: ${o.edm.parts.map(k => EM_PARTS[k] || k).join(", ")}. `,
    !noSrc(o) && el("span", { class: "bad" }, (o.source === "shopify" ? "Shopify" : "Hana") + " still has the old ones.")) : null;
  // 063: this is a second delivery / this order has one
  const ag = o.again, rd = o.redelivery;
  const rdLine = ag ? el("div", { class: "rdl" }, el("span", {}, el("b", {}, nthTime(o) + " delivery, no charge. "), againWhy(o),
      el("small", {}, `Asked by ${ag.by || "the team"}, ${fmtStamp(ag.at)}.` + (ag.first_at ? ` The one before was delivered ${fmtStamp(ag.first_at)}.` : "") + (ag.tell ? " The buyer gets one message, when it is delivered." : " Nobody is messaged."))),
      B("Open the one before", () => swapOrder(ag.prev || ag.of), "s"))
    : rd ? el("div", { class: "rdl" }, el("span", {}, el("b", {}, rd.status === "delivered" ? "Delivered again. " : "Being delivered again. "), [dayLabel(rd.due_date), rd.status !== "delivered" && ST[rd.status]].filter(Boolean).join(" \u00b7 ")),
      B("Open it", () => swapOrder(rd.id), "s")) : null;
  const picEdit = emCan(o) && el("div", { class: "acts picacts" }, B("Change picture or link", () => editMoreBox(o, "image"), "s q", { title: "Pick one of the store's arrangements, or paste a picture address and a link. It asks first." }));
  const texts = !c || !c.phones.length || !open_(o) ? null : o.sms_updates ? el("div", { class: "acts" }, el("small", {}, "Order texts are on for this buyer."), B("They said no", () => act(o, "sms_no"), "q s"))
    : el("div", { class: "acts" }, el("small", {}, o.sms_asked ? "Buyer said no to texts." : "Ask: “May we text you updates about this order?”"), B("Said yes", () => act(o, "sms_yes"), "s"), !o.sms_asked && B("Said no", () => act(o, "sms_no"), "q s"));
  // The Burq courier's positions are kept (about every 20 seconds while it is on its way), so the route can be looked
  // at afterwards: did it go to the right street? `near` = the closest any reading came to the address.
  const burqHere = o.fulfil === "delivery" && ((d && d.provider === "burq") || (o.deliveries || []).some(y => y.provider === "burq"));
  const csig = o.id + "|" + ((d && d.located_at) || "") + "|" + o.status;
  if (burqHere && courier.sig !== csig) { if (courier.id !== o.id) courier.pts = null; courier.id = o.id; courier.sig = csig;
    call("dash_trail", { p_order: o.id }).then(r => { if (courier.id === o.id) { courier.pts = r.courier || []; if (route.order === o.id) drawer(); } }).catch(() => {}); }
  const cut = o.delivered_at ? new Date(o.delivered_at).getTime() + 120000 : Infinity;
  const cpts = burqHere && courier.id === o.id && courier.pts ? courier.pts.filter(p => new Date(p[2]).getTime() <= cut) : [];
  const path = o.trail.length ? o.trail : cpts, dest = stopAt(o);
  const near = cpts.length && dest ? cpts.reduce((best, p) => { const m = milesBetween({ lat: p[0], lng: p[1] }, dest); return !best || m < best.m ? { m, at: p[2] } : best; }, null) : null;
  const noRoute = burqHere && courier.id === o.id && courier.pts && !cpts.length && !(d && d.lat);
  const routeNote = noRoute ? el("small", { class: "sub" }, o.status === "delivered" || o.status === "cancelled"
      ? "No route was saved for this delivery. The courier's route is kept only for Burq deliveries made from the afternoon of Nov 30, 2026 on; earlier ones were not recorded."
      : "The courier's route will show here once the courier is on the way.")
    : !cpts.length ? null : el("small", { class: near && near.m > 0.12 && o.status === "delivered" ? "rt-late" : "sub" },
    `The courier's route: ${cpts.length} position reading${cpts.length === 1 ? "" : "s"}, ${fmtTime(cpts[0][2])} to ${fmtTime(cpts[cpts.length - 1][2])}.`
    + (near ? (near.m <= 0.12 ? ` It came to the address (within about ${Math.max(50, Math.round(near.m * 5280 / 50) * 50)} feet) at ${fmtTime(near.at)}.`
      : ` The closest it came to the address was ${near.m < 0.19 ? Math.round(near.m * 5280 / 50) * 50 + " feet" : near.m.toFixed(1) + " miles"} (at ${fmtTime(near.at)})` + (o.status === "delivered" ? ": check it went to the right door." : ".")) : ""));
  const mapNode = (path.length || (d && d.lat)) ? (drawer.map && drawer.mapFor === o.id ? drawer.map : (drawer.mapFor = o.id, drawer.map = el("div", { class: "map" }))) : null;
  // The arrangement's picture: website orders carry their product photo; Hana orders (phone, walk-in, wire) have none.
  // Clicking it opens the arrangement itself: the product page for a website order; for a Hana order the link the sender
  // put in the order (wire orders sometimes carry one), else a picture search for its name.
  const web = o.channel === "web", first = (x.items && x.items[0] && x.items[0].name) || o.arrangement || "flower arrangement";
  const sent = ([o.instructions, ...(x.items || []).map(it => it.name)].filter(Boolean).join(" ").match(/https:\/\/[^\s"'<>)]+/) || [])[0];
  const picHref = safeUrl(x.product_url) ? x.product_url : web ? "https://bloomingtreasure.com/search?q=" + encodeURIComponent(o.arrangement || "")
    : safeUrl(sent) ? sent : "https://www.google.com/search?tbm=isch&q=" + encodeURIComponent(first + (o.channel === "wire" && x.hana_type ? " " + x.hana_type.replace(/\s*order$/i, "") : ""));
  const picTitle = !web && safeUrl(x.product_url) ? "Open the link saved for this arrangement" : web ? "Open this arrangement on the website" : sent ? "Open the link that came with this order" : "Search for pictures of this arrangement";
  const picLink = { href: picHref, target: "_blank", rel: "noopener noreferrer", title: picTitle };
  // Once the shop has added its own photo of the arrangement, that is the picture (the newest one); the website's stays one click away.
  const reals = (o.media_list || []).filter(m => m.kind === "bloom" && m.type !== "video" && m.path && !["pending", "archived"].includes(m.state));
  const realM = reals.find(m => m.path === o.bloom) || reals[reals.length - 1] || null;
  const picWeb = realM ? el("a", { class: "piclnk", ...picLink }, safeUrl(o.image) ? "See the website picture" : web ? "Open it on the website" : "Look it up") : null;
  const pic = realM ? el("button", { type: "button", class: "pic real", title: "Your photo of this arrangement. Click to see it large.", onclick: () => viewMedia(realM, delMedia, showMedia) },
      realPic(el("img", { alt: "Your photo of " + (o.arrangement || "this arrangement") }), realM.path, ""), el("span", { class: "pictag" }, "Your photo"))
    : safeUrl(o.image) ? el("a", { class: "pic", ...picLink }, el("img", { src: o.image + (o.image.includes("?") ? "&" : "?") + "width=900", alt: o.arrangement || "Arrangement" }))
    : el("a", { class: "pic none", ...picLink }, el("small", { class: "sub" }, web ? "This product has no picture on the website. Click to open it there."
      : sent ? "No picture came with this order. Click to open the link the sender included." : isInv(o) ? "No picture on this order: it came from an invoice. Add one with Change picture or link, or click to search for what it looks like." : "No picture came with this order (Hana sends text only). Click to search for what it looks like."));
  // The size, right on the picture. `pic_size` (loop/sync.py) says whose photo this is: the size's own, or "one" when the
  // website has only one photo for every size. Nothing is claimed about a picture somebody changed here.
  const sizes = sizesOf(o), own = emHas("image") || x.pic_size == null ? null : x.pic_size;
  const sizeBar = sizes.length ? el("div", { class: "szbar " + sizes[0].toLowerCase() }, el("b", {}, "Make it " + sizes.join(" and ")),
    !realM && safeUrl(o.image) && own != null && sizes.length === 1 && el("small", {}, own === sizes[0] ? `This is the ${own} photo.` : `The website has no ${sizes[0]} photo for this one. Make it fuller than the picture.`)) : null;
  // Wrapped or in a vase, under the size (same words as the tag; the paper / vase by name when the order says which)
  const pres = presOfOrder(o), presBar = pres.wrap || pres.vase ? el("div", { class: "prbars" },
    pres.wrap && el("div", { class: "prbar wrap" }, el("b", {}, "Wrapped"), pres.paper && el("small", {}, "Paper: " + pres.paper)),
    pres.vase && el("div", { class: "prbar vase" }, el("b", {}, "In a " + pres.vase.toLowerCase()), pres.vaseName && el("small", {}, pres.vaseName))) : null;
  const extras = x.extras && kv(Object.entries(x.extras).filter(([k]) => !["To", "Delivery date", "Pickup date", "Sender phone", "Occasion"].includes(k)
    && !(o.edw && ["Delivery time", "Pickup time"].includes(k))));      // 060: the day was changed here, so the website's old time is not repeated     // Vase, Notes, Fulfillment, Delivery time...
  // ---- The boxes of the popup (owner, 2026-12-01: "too much going on ... everything seems all same like a long
  // document"). Each box has its own icon and colour (S), the long history boxes start closed (fold), and the order is:
  //   PC, three columns:  picture, deliver to, photos  |  items, card message, banner, delivery (driver / Burq)  |
  //                       driver chat, wire service, buyer, tracking page, notes (closed), who did what (closed)
  //   Phone, one column:  picture, deliver to, items, card message, banner, delivery, photos, then the third column.
  const S = (kind, ic, title, ...kids) => kids.flat().some(Boolean) ? el("section", { class: "sec k k-" + kind }, el("h3", {}, el("span", { class: "kic" }, icon(ic, 15)), title), kids) : null;
  const fold = (kind, ic, title, hint, ...kids) => el("details", { class: "sec k fold k-" + kind, open: drawer.open[kind] ? true : null, ontoggle: e => { drawer.open[kind] = e.target.open; } },
    el("summary", {}, el("span", { class: "kic" }, icon(ic, 15)), el("span", {}, title), el("small", {}, hint || "")), el("div", { class: "in-fold" }, kids));
  const np = wirePrice(o);
  // 059: a change made in Bloom Desk that is still in force (o.ed), and where the source stands
  const edSh = o.ed && o.ed.shopify, edSay = !o.ed ? null
    : noSrc(o) ? ["", false]
    : o.source !== "shopify" ? ["Hana still shows the old address: change it in Hana too.", true]
    : !edSh || edSh.state === "done" ? ["Shopify has the new address too.", false]
    : edSh.state === "failed" ? [`NOT changed in Shopify: ${edSh.note || "Shopify did not answer"}. Change it in Shopify yourself. Bloom Desk uses the new address.`, true]
    : ["Shopify gets the new address within a minute or two (the shop PC does it, so it must be on).", false];
  const edLine = o.ed && el("small", { class: "edsay" }, `Changed in Bloom Desk${o.ed.by ? " by " + o.ed.by : ""}, ${fmtStamp(o.ed.at)}. `, el("span", { class: edSay[1] ? "bad" : "" }, edSay[0]));
  // 060: its day was changed in Bloom Desk and that change is still in force (o.edw)
  const edwSrc = o.edw && o.edw.src || {}, edwLine = o.edw && el("small", { class: "edsay", id: "edw-say" },
    `Day changed in Bloom Desk${o.edw.by ? " by " + o.edw.by : ""}, ${fmtStamp(o.edw.at)} (it was ${edwSrc.date ? fmtDate(edwSrc.date) : "no day"}${edwSrc.window ? ", " + edwSrc.window : ""}). `,
    !noSrc(o) && el("span", { class: "bad" }, o.source === "shopify" ? "Shopify still shows the old day." : "Hana still shows the old day: change it in Hana too."));
  const dayBtn = edwCan(o) && B("Change day", () => editWhenBox(o), "s q", { title: "Change the day or the time. It asks first." });
  const secTo = o.fulfil === "delivery" ? S("to", "pin", "Deliver to", r ? [el("b", { class: "big" }, r.name || o.for || ""), el("div", { class: "addr" }, addr),
        el("div", { class: "acts" }, el("a", { class: "btn s q", href: "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(addr), target: "_blank", rel: "noopener noreferrer" }, icon("pin", 15), " Map"),
          r.phone && el("a", { class: "btn s q", href: "tel:" + r.phone }, icon("phone", 15), " " + phoneNice(r.phone)), B("Copy address", () => copyText(addr, "Address"), "s q"),
          edCan(o) && B("Change address", () => editToBox(o), "s q", { title: "Change who it is for, their phone or the delivery address. It asks first." }), dayBtn), edLine, edwLine]
          : [el("small", {}, "No address on this order."), dayBtn && el("div", { class: "acts" }, dayBtn), edwLine],
        o.instructions && el("small", { class: "sub ilbl" }, "Delivery instructions"), o.instructions && el("div", { class: "quote" }, o.instructions), o.addr_note && el("small", { class: "sub" }, "Driver's note for this address: " + o.addr_note), extras)
    : o.fulfil === "pickup" ? S("to", "pin", "Pickup", el("b", { class: "big" }, dayLabel(o.due_date) + (o.due_window ? " · " + o.due_window : "")), dayBtn && el("div", { class: "acts" }, dayBtn), edwLine,
        o.instructions && el("small", { class: "sub ilbl" }, "Instructions"), o.instructions && el("div", { class: "quote" }, o.instructions), extras) : null;
  const secPhotos = S("ph", "camera", "Photos and videos", o.media_list.length || mine.length || courierPics.length ? el("div", { class: "tiles" }, o.media_list.map(f => mediaTile(f, delMedia, showMedia)), mine.map(sendingTile), courierPics.map(courierTile)) : el("small", { class: "sub" }, "Nothing added yet."), drawer.bar,
        el("div", { class: "acts" }, B([icon("camera", 15), " Arrangement photo"], () => upload("bloom"), "s", { title: "The buyer sees this on the tracking page, and it marks the order ready." }),
          B("Delivery proof", () => upload("proof"), "s q"), B("Other", () => upload("other"), "s q")),
        (o.media_list.length || courierPics.length) ? el("small", { class: "sub" }, "Added the wrong one? Tap it, then Delete.") : null);
  if (secPhotos) secPhotos.classList.add("ph");
  const secItems = S("items", "orders", ["Items ", emEdit("items")],
        el("div", { class: "items" }, (x.items || []).map(it => el("div", { class: "it" }, el("span", { class: "q" }, (Number(it.qty) || 1) + "×"), el("span", { class: "n" }, itemName(it.name)), el("span", { class: "p" }, money(it.amount))))),
        kv([["Products", money(m.product)], ["Delivery", money(m.delivery)], ["Wire relay", money(m.relay)], ["Tax", money(m.tax)], ["Discount", m.discount && Number(m.discount) ? "-" + money(m.discount) : ""], ["Tip", money(m.tip)],
          np && ["Total when it came in", money(np.was)]]),
        isAgain(o) ? el("small", { class: "sub" }, "No charge: the price is on the first order, so the sale is counted once.") : el("div", { class: "total" }, el("span", {}, "Total"), el("b", {}, money(np ? np.now : o.total))),
        np && el("small", { class: "np" }, `The wire service changed the price to ${money(np.now)}${np.at ? " on " + fmtStamp(np.at) : ""}. It came in at ${money(np.was)}.`),
        kv([["Paid by", x.payment], ["Coupon", x.coupon], ["Taken by", x.taken_by], ["Occasion", o.occasion]]), edmLine);
  const secCard = x.card ? S("card", "card", ["Card message ", B("Copy", () => copyText(x.card, "Card message"), "s q"), " ", emEdit("card")], el("div", { class: "quote" }, x.card),
        emHas("card") && el("small", { class: "edsay", id: "edm-card" }, el("span", { class: "bad" }, "Added or changed in Bloom Desk. To write it, use “Write it in Card Studio” on the shop PC: that hands this message over. Card Studio's own list does not have it until then.")),
        el("div", { class: "acts" }, ON_SHOP_PC && B([icon("card", 15), " Write it in Card Studio"], () => openStudio("card", o.order, false, { m: x.card, to: ((o.recipient || {}).name || o.for || ""), day: o.due_date || "", ch: emHas("card") }), "s", { title: "Opens this card in Card Studio, ready to write on the right card." }),
          el("small", { class: "sub" }, isAgain(o) ? "Needs the card again? Write it, or use the first one." : isInv(o) && !x.card_written ? "" : x.card_written ? "Written by the pen " + fmtStamp(x.card_written) : "Not written yet")))
    : open_(o) ? S("card", "card", "Card message", el("small", { class: "sub" }, "This order came without a card message."),
        el("div", { class: "acts" }, B("+ Add a card message", () => editMoreBox(o, "card"), "s", { id: "add-card", title: "Type the message here. It asks before it saves." }))) : null;
  const secBanner = x.banner ? S("banner", "ribbon", ["Banner ", x.banner.text && B("Copy", () => copyText(x.banner.text, "Banner wording"), "s q")],
        x.banner.text ? el("div", { class: "quote" }, x.banner.text) : el("small", { class: "sub" }, "The wording was not found by itself: Ribbon Studio shows the order's notes to pick it from."),
        x.banner.style && el("small", { class: "sub" }, x.banner.style),
        el("div", { class: "acts" }, ON_SHOP_PC && B([icon("ribbon", 15), " Print it in Ribbon Studio"], () => openStudio("ribbon", o.order), "s", { title: "Opens this order's banner in Ribbon Studio with the wording filled in. Check it, then print." }),
          el("small", { class: "sub" }, isAgain(o) ? "" : x.banner.printed ? "Printed " + fmtStamp(x.banner.printed) : "Not printed yet"))) : null;
  const secDelivery = o.fulfil === "delivery" && o.status !== "cancelled" ? S("dlv", "deliveries", "Delivery",
        d && kv([[d.provider === "burq" ? "Burq courier" : "Shop driver", d.driver || "not assigned yet"], ["Vehicle", d.vehicle], ["Status", (d.status || "").replace(/_/g, " ")], ["Arriving about", o.status === "out" ? fmtTime(d.eta) : ""],
          safeUrl(d.tracking_url) && ["Burq tracking", el("a", { class: "btn s q", href: d.tracking_url, target: "_blank", rel: "noopener noreferrer" }, "Open")],
          ...(isOwner() && o.courier_cost != null ? [["Burq charged the shop", money(o.courier_cost / 100)], ["Customer paid for delivery", Number(m.delivery) ? money(m.delivery) : "nothing"],
            ["Difference", (Number(m.delivery || 0) * 100 >= o.courier_cost ? "+" : "-") + money(Math.abs(Number(m.delivery || 0) - o.courier_cost / 100))]] : [])]),
        burqDead(o) && el("small", { class: "rt-late" }, d.status === "provider_canceled" ? "Burq's courier cancelled. Burq sometimes finds another by itself; if this stays, book another courier or give it to your own driver below."
          : "Burq's courier fell through (" + (d.status || "").replace(/_/g, " ") + "). Book another courier or give it to your own driver below."),
        burqDead(o) && o.status === "out" && el("small", { class: "sub" }, "The order is marked on its way. If the flowers are back at the shop, tap \"Could not deliver\" and then \"Sorted, clear it\" to send it out again."),
        canPlan(o) && el("div", { class: "acts" }, d && d.provider === "own" && el("small", { class: "sub" }, "Give it to someone else:"), driverPick(o)),
        d && d.provider === "own" && d.driver_id && ["received", "preparing", "ready", "out"].includes(o.status) && el("div", { class: "acts" },
          B("Take it back from " + (d.driver || "the driver").split(" ")[0], () => takeBack(o), "s q", { title: "Removes the driver. If it is marked on its way, that step is undone first." })),
        canPlan(o) && burqLine(o), ownVsBurq(o), !mapNode && routeNote,
        o.deliveries.filter(y => safeUrl(y.proof_url)).map(y => el("a", { class: "btn s q", href: y.proof_url, target: "_blank", rel: "noopener noreferrer" }, "Burq's delivery photo"))) : null;
  // The map has its own box (owner 2026-12-01: on a PC it sits in the left column under Photos and videos; in one
  // column it follows the Delivery box). "Live map" while a driver or courier is on the way with a position.
  const secMap = mapNode ? S("map", "pin", o.status === "out" && d && d.lat ? "Live map" : "Delivery route", mapNode, routeNote) : null;
  const secBuyer = S("buyer", "customers", "Buyer", c ? [el("div", { class: "row" }, el("b", { class: "grow" }, c.name || "No name"), B(`${c.orders} order${c.orders === 1 ? "" : "s"} · ${money(c.spent)}`, () => openCustomer(c.id), "s q")),
        el("div", { class: "acts" }, c.phones.map(p => el("a", { class: "btn s q", href: "tel:" + p }, icon("phone", 15), " " + phoneNice(p))),
          c.phones.slice(0, 1).map(p => B([icon("chat", 15), " Text"], () => openChat(p), "s q")), c.emails.map(e => el("a", { class: "btn s q", href: "mailto:" + e }, e)), x.invoice && B("Invoice " + invNo(x.invoice.number), () => invOpen(x.invoice.id), "s q", { id: "o-invoice" })),
          x.invoice && el("small", { class: "sub" }, "Paid by invoice. This customer gets the usual order updates."), texts]
        : x.invoice ? [el("div", { class: "row" }, el("b", { class: "grow" }, x.buyer || "No name"), B("Invoice " + invNo(x.invoice.number), () => invOpen(x.invoice.id), "s q", { id: "o-invoice" })),
            el("div", { class: "acts" }, x.invoice.phone && el("a", { class: "btn s q", href: "tel:" + x.invoice.phone }, icon("phone", 15), " " + phoneNice(x.invoice.phone)),
              x.invoice.phone && B([icon("chat", 15), " Text"], () => openChat(x.invoice.phone), "s q"), x.invoice.email && el("a", { class: "btn s q", href: "mailto:" + x.invoice.email }, x.invoice.email)),
            el("small", { class: "sub" }, "Paid by invoice. No automatic messages go to this customer.")]
        : el("small", {}, x.buyer || "No buyer details", x.wire_no ? " · wire order " + x.wire_no : "", o.channel === "walkin" ? " (walk-in sales have no customer record)" : ""));
  const secTrack = o.channel !== "walkin" && o.channel !== "wire" ? S("track", "messages", "Customer's tracking page",
      // the very link the customer gets in the email / text, written out so it can be read, selected and checked (owner 2026-12-03)
      el("a", { class: "tlink", href: TRACK + o.token, target: "_blank", rel: "noopener noreferrer", title: "The link the customer gets" }, (TRACK + o.token).replace("https://", "")),
      el("div", { class: "acts" }, B("Copy link", () => copyText(TRACK + o.token, "Tracking link"), "s q"),
        el("a", { class: "btn s q", href: TRACK + o.token, target: "_blank", rel: "noopener noreferrer" }, "Open"),
        c && c.phones && c.phones.length ? B("Text the link", () => textLink(o, c.phones[0]), "s q", { title: "Puts the link in the Texts box for the buyer's number. Nothing is sent until you press Send there." }) : null,
        o.source === "shopify" && /^\d+$/.test(o.ref || "") && el("a", { class: "btn s q", href: "https://admin.shopify.com/store/bloomingtreasure/orders/" + o.ref, target: "_blank", rel: "noopener noreferrer" }, "Open in Shopify")),
        o.messages.length ? el("ul", { class: "tl" }, o.messages.map(g => el("li", {}, el("time", {}, fmtStamp(g.sent_at || g.send_after)), el("span", {}, MSG[g.template] || g.template, " · ", MSG_STATE[g.state] || g.state, g.channel ? " by " + g.channel : "")))) : null) : null;
  // "How did they find us?": the automatic answer with its reason, and a menu to correct it (a person's pick always wins).
  if (!drawer.came || drawer.came.id !== o.id) { drawer.came = { id: o.id, r: null }; loadCame(o.id); }
  const cm = drawer.came.r, cs = cm && cm.came && CAME[cm.came];
  const secCame = cm && o.channel !== "wire" && !isAgain(o) ? S("came", "search", "How did they find us?",
      el("div", { class: "row" }, cs ? el("b", { class: "grow camel" }, srcBadge(cm.came), cs[1]) : el("span", { class: "sub grow" }, "Not known yet"),
        select(CAME_PICK.map(([v, t]) => [v, v ? t : cm.fixed ? "Back to automatic" : "Change…"]), cm.fixed || "", v => setCame(o, v), "How did they find us")),
      el("small", { class: "sub" }, cm.fixed ? "Picked by hand." + (cm.auto && cm.auto !== cm.fixed && CAME[cm.auto] ? " The automatic answer was: " + CAME[cm.auto][1] + "." : "") : cm.note || (cs ? "" : "Worked out within 15 minutes of the order coming in."))) : null;
  // Notes and the history start closed. A note somebody typed is still seen without opening: it is on the closed bar.
  const typed = o.events.filter(e => e.type === "note.added" && e.note), lastEv = o.events[o.events.length - 1];
  const secNotes = fold("notes", "activity", "Notes and history",
        typed.length ? `${typed.length} note${typed.length === 1 ? "" : "s"} · “${typed[typed.length - 1].note}”` : lastEv ? `${EV[lastEv.type] || lastEv.type} · ${fmtStamp(lastEv.at)}` : "",
        drawer.note, el("div", { class: "acts" }, B("Add note", () => drawer.note.value.trim() && act(o, "note", { text: drawer.note.value.trim() }).then(() => { drawer.note.value = ""; }), "s")),
        el("ul", { class: "tl" }, o.events.slice().reverse().map(e => el("li", {}, el("time", {}, fmtStamp(e.at)), el("span", {}, el("b", {}, EV[e.type] || e.type), e.note ? ": " + e.note : "", el("small", { class: "sub" }, " · " + [e.by, SRC[e.source] || e.source].filter(Boolean).join(", ")))))));
  if (typed.length) secNotes.classList.add("has-note");
  const secWho = o.audit && o.audit.length ? fold("who", "team", "Who did what", `owner only · ${o.audit.length} line${o.audit.length === 1 ? "" : "s"}`,
        el("ul", { class: "tl" }, o.audit.map(a => el("li", {}, el("time", {}, fmtStamp(a.at)), el("span", {}, (a.actor || "Someone") + ": " + (ACT[a.action] || a.action)))))) : null;
  drawerBox.replaceChildren(el("div", { class: "scrim", onclick: closeDrawer }), el("aside", { class: "drawer wide", role: "dialog", "aria-modal": "true", "aria-label": "Order " + ordNo(o.order) },
    el("header", {}, el("div", { class: "row" }, el("h2", {}, plain(o.arrangement) || "Order"), el("button", { class: "x", type: "button", "aria-label": "Close", onclick: closeDrawer }, icon("close", 20))),
      el("div", { class: "tags" }, chTag(o), stPill(o), o.fulfil === "pickup" && el("span", { class: "tag pk" }, "Pickup"), o.tone === "quiet" && el("span", { class: "tag q" }, "Sympathy: quiet wording"),
        (o.problem || o.issue) && el("span", { class: "tag b" }, o.problem === "delayed" ? "Running late" : "Could not deliver"), x.hana_status === "Rejected" && el("span", { class: "tag b" }, "Rejected in Hana"),
        el("span", { class: "sub" }, [ordNo(o.order), dayLabel(o.due_date), o.due_window].filter(Boolean).join(" · "))),
      o.status !== "cancelled" && el("div", { class: "steps", title: ST[o.status] }, [0, 1, 2, 3, 4].map(i => el("span", { class: i <= rank ? "on" : "" }))),
      cxLine, rdLine,
      moves.length || cxBtn || emBtn ? el("div", { class: "acts" }, moves, emBtn, cxBtn) : null),
    el("div", { class: "body" },
      el("div", { class: "pcol c1" }, sizeBar, presBar, pic, picWeb, picEdit, secTo, secPhotos, secMap),
      el("div", { class: "pcol c2" }, secItems, secCard, secBanner, secDelivery),
      el("div", { class: "pcol c3" }, driverChatBox(o), o.channel === "wire" && o.source === "hana" && wireBox(o), secBuyer, secCame, secTrack, secNotes, secWho))));
  if (mapNode) drawMap(mapNode, [...(dest && path.length ? [{ ...dest, label: "Address", cls: "stop" }] : []),
    ...(d && d.lat ? [{ lat: d.lat, lng: d.lng, label: (d.driver || "Driver").split(" ")[0] + " · " + fmtTime(d.located_at), cls: d.provider === "burq" ? "b" : "" }]
      : cpts.length ? [{ lat: cpts[cpts.length - 1][0], lng: cpts[cpts.length - 1][1], label: "Courier, last reading " + fmtTime(cpts[cpts.length - 1][2]), cls: "b" }] : [])], path);
}

// ------------------------------------------------------------------------------------------ Cancel an order (057)
// Owner 2026-12-08: "allow me to cancel an order on bloom desk". One box: a reason, what it does and does NOT do for
// this kind of order (nobody is told, nothing is refunded, Shopify / Hana / the wire service / a booked Burq courier
// are not touched), then one yes. "Put it back" takes it back.
// 058 (owner: "Yes, Shopify too"): an order that lives in Shopify has a tick "Also cancel it in Shopify", on by default.
// The shop PC cancels it there 10 minutes later: no refund, no email. A delivered order has no tick (Shopify does not
// cancel a fulfilled order).
const cxShopCan = o => o.source === "shopify" && o.status !== "delivered";
const CXL_WHY = [["customer", "Customer cancelled"], ["duplicate", "Duplicate order"], ["test", "Test order"], ["cannot", "We cannot fill it"], ["other", "Other"]];
function cancelSays(o, shop) {      // [sentence, is a warning]; shop = the Shopify tick is on
  const d = o.delivery, src = o.source === "shopify" ? "Shopify" : "Hana", drv = d && d.driver ? d.driver.split(" ")[0] : "The driver";
  if (isAgain(o)) return [
    ["Only this second delivery is cancelled. The first one stays in the history as delivered.", false],
    ["Nobody is told and no money moves.", false],
    shopHas(o) ? [`${drv} has it ${o.status === "out" ? "and is on the way with it" : "on the route"}. It leaves the driver app: tell ${drv === "The driver" ? "the driver" : drv}.`, o.status === "out"] : null,
    burqLive(o) && open_(o) ? ["A Burq courier is booked for it. This does NOT cancel the courier: cancel it in Burq (app.burqup.com).", true] : null,
    ["A wrong tap can be taken back: open the order and press Put it back.", false]].filter(Boolean);
  if (isInv(o)) return [
    ["It leaves Today, Orders, Deliveries and the sales figures. It stays in All orders, marked Cancelled.", false],
    ["The invoice stays paid and no money is refunded. Giving money back is your own step.", true],
    ["Nobody is told.", false],
    shopHas(o) ? [`${drv} has it ${o.status === "out" ? "and is on the way with it" : "on the route"}. It leaves the driver app: tell ${drv === "The driver" ? "the driver" : drv}.`, o.status === "out"] : null,
    burqLive(o) && open_(o) ? ["A Burq courier is booked for it. This does NOT cancel the courier: cancel it in Burq (app.burqup.com).", true] : null,
    ["A wrong tap can be taken back: open the order and press Put it back.", false]].filter(Boolean);
  return [
    ["It leaves Today, Orders, Deliveries and the sales figures. It stays in All orders, marked Cancelled.", false],
    o.channel === "wire" ? ["The wire service is NOT told, and the order stays open in Hana. To turn it down, use Reject in the Wire service box or cancel it in Hana.", true]
      : o.customer ? ["The buyer is NOT told by this. Messages that have not gone out yet are stopped, and their tracking page will say the order was cancelled. Call or text them yourself.", true] : null,
    o.channel === "wire" ? null
      : shop ? ["It is also cancelled in Shopify, 10 minutes from now. Shopify sends the buyer no email.", false]
      : o.source === "shopify" && o.status === "delivered" ? ["Shopify does not cancel an order that is already fulfilled, so it stays as it is in Shopify.", true]
      : [`The order stays as it is in ${src}: cancel it there too.`, true],
    o.channel === "wire" ? null : [`No money is refunded. To give money back, refund the order in ${src}.`, true],
    shopHas(o) ? [`${drv} has it ${o.status === "out" ? "and is on the way with it" : "on the route"}. It leaves the driver app: tell ${drv === "The driver" ? "the driver" : drv}.`, o.status === "out"] : null,
    burqLive(o) && open_(o) ? ["A Burq courier is booked for it. This does NOT cancel the courier: cancel it in Burq (app.burqup.com).", true] : null,
    o.status === "delivered" ? ["This order is already marked delivered.", true] : null,
    shop ? ["A wrong tap can be taken back for 10 minutes: open the order and press Put it back. Once Shopify is cancelled it cannot be put back.", false]
      : ["A wrong tap can be taken back: open the order and press Put it back.", false]].filter(Boolean);
}
function cancelBox(o) {
  let why = "", shop = cxShopCan(o);
  const list = el("ul", { class: "cxlist" });
  const says = () => list.replaceChildren(...cancelSays(o, shop).map(([s, bad]) => el("li", { class: bad ? "bad" : "" }, s)));
  const tick = cxShopCan(o) && el("label", { class: "cxtick" }, el("input", { type: "checkbox", id: "cx-shop", checked: "", onchange: e => { shop = e.target.checked; says(); } }),
    el("span", {}, "Also cancel it in Shopify"));
  says();
  const note = el("input", { class: "in", id: "cx-note", maxlength: 300, placeholder: "A few words (needed for Other)", "aria-label": "Why, in a few words" });
  const chips = el("div", { class: "chips", role: "group", "aria-label": "Why is it cancelled" }, CXL_WHY.map(([v, text]) => el("button", { class: "chip", type: "button", "aria-pressed": "false", "data-v": v,
    onclick: e => { why = v; for (const b of chips.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); yes.disabled = false; if (v === "other") note.focus(); } }, text)));
  const yes = B("Yes, cancel this order", async () => {
    if (!why || busy) return;
    if (why === "other" && !note.value.trim()) { toast("Say in a few words why.", true); note.focus(); return; }
    busy = true; yes.disabled = true;
    try {
      await call("dash_cancel", { p_order: o.id, p_reason: why, p_note: note.value.trim(), p_shopify: shop });
      m.remove();
      await Promise.all([refresh(), route.order && loadDetail()]);
      if (detail) detail.line = feedLine(detail.id);
      toast("Cancelled: " + label(o) + (shop ? ". Shopify follows in 10 minutes." : ""), false, ["Put it back", () => putBack(o, true)]);
    }
    catch (e) { toast("Not cancelled: " + e.message, true); yes.disabled = false; }
    finally { busy = false; show(); }
  }, "p cxyes", { disabled: true, id: "cx-yes" });
  const m = modal("Cancel this order?", el("p", { class: "cxwho" }, el("b", {}, label(o)), o.arrangement ? " · " + plain(o.arrangement) : ""),
    el("div", { class: "cxsec" }, el("b", {}, "Why?"), chips, note),
    tick, list,
    el("div", { class: "acts" }, yes, B("No, keep it", () => m.remove(), "q")));
}
// ------------------------------------------------------------------------------------------ Deliver it again (063)
// Owner 2026-12-17: "add an option to redeliver an order which puts it back in the queue (this is for an order that the
// customer did not like ...)". A delivered delivery gets a SECOND order next to it: same number, address, items and
// card, no price, in "To make" for the chosen day. The first one stays delivered, with its photos.
const rdCan = o => o.status === "delivered" && o.fulfil === "delivery" && !o.redelivery;
const RD_WHY = [["unhappy", "Customer did not like it"], ["damaged", "Arrived damaged or wilted"], ["wrong", "Something wrong or missing"], ["address", "Went to the wrong place"], ["other", "Other"]];
const swapOrder = id => { detail = null; location.replace("#/" + route.view + "/o/" + id); };      // the other delivery, in the same popup
function redeliverBox(o) {
  let why = ""; const buyer = o.customer && ["web", "phone"].includes(o.channel), src = o.source === "shopify" ? "Shopify" : "Hana", f = { date: home.today, win: "" };
  const waits = (o.messages || []).some(g => ["queued", "shadow"].includes(g.state) && ["review_ask", "review_nudge", "thank_you_15"].includes(g.template));
  const norm = v => String(v || "").trim().toLowerCase(), list = el("ul", { class: "cxlist" }), hint = el("small", { class: "sub", id: "rd-hint" });
  const wrong = () => !why ? "Pick why." : !/^\d{4}-\d{2}-\d{2}$/.test(f.date) ? "Pick a day." : f.date < home.today ? "That day is already past." : why === "other" && !note.value.trim() ? "Say in a few words why." : "";
  const says = () => {
    list.replaceChildren(...[
      [`It goes into To make for ${f.date === home.today ? "today" : dayLabel(f.date) || "that day"}, marked Redelivery, with the same address, items and card. You can change any of them on it afterwards.`, false],
      ["This first delivery stays in the history, with its photos.", false],
      [`No charge and no refund: no money moves, and the sale is counted once.${isInv(o) ? "" : ` ${src} keeps showing it as delivered.`}` + (o.channel === "wire" ? " The wire service is not told." : ""), false],
      !buyer ? ["Nobody is messaged.", false] : tell.checked ? ["The buyer gets nothing now, and one message when it is delivered.", false] : ["The buyer is not messaged at all. Tell them yourself.", false],
      waits && ["Their review invitation and thank-you code wait until the day after the second delivery.", false]].filter(Boolean).map(([s]) => el("li", {}, s)));
    const w = wrong(); hint.textContent = w; yes.disabled = !!w;
    for (const c of times.children) c.setAttribute("aria-pressed", String(norm(c.dataset.v) === norm(f.win)));
  };
  const tell = el("input", { type: "checkbox", id: "rd-tell", checked: "", onchange: () => says() });
  const note = el("input", { class: "in", id: "rd-note", maxlength: 300, placeholder: "What to do differently this time (the team and the driver see this)", "aria-label": "What to do differently this time", oninput: () => says() });
  const chips = el("div", { class: "chips", role: "group", "aria-label": "Why is it delivered again" }, RD_WHY.map(([v, text]) => el("button", { class: "chip", type: "button", "aria-pressed": "false", "data-v": v,
    onclick: e => { why = v; for (const b of chips.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); if (v === "other") note.focus(); says(); } }, text)));
  const day = el("input", { class: "in", type: "date", id: "rd-date", value: f.date, min: home.today, "aria-label": "Delivery day", oninput: e => { f.date = e.target.value; says(); } });
  const win = el("input", { class: "in", id: "rd-win", maxlength: 40, placeholder: "Any time, or type one (2pm - 4pm)", "aria-label": "Time", oninput: e => { f.win = e.target.value; says(); } });
  const times = el("div", { class: "chips", role: "group", "aria-label": "Common times" }, [""].concat(N_TIMES.delivery.filter(Boolean)).map(v => el("button", { class: "chip", type: "button", "aria-pressed": "false", "data-v": v,
    onclick: () => { f.win = v; win.value = v; says(); } }, v || "Any time")));
  const yes = B("Yes, deliver it again", async () => {
    if (busy || wrong()) return;
    busy = true; yes.disabled = true;
    try {
      const r = await call("dash_redeliver", { p_order: o.id, p_date: f.date, p_window: f.win.trim(), p_why: why, p_note: note.value.trim(), p_tell: !!buyer && tell.checked });
      m.remove();
      await refresh().catch(() => {});
      if (route.order) swapOrder(r.id); else openOrder(r.id);
      toast(`Back in the queue: ${label(o)}, ${f.date === home.today ? "today" : dayLabel(f.date)}. It is in To make.`);
    }
    catch (e) { toast("Not done: " + e.message, true); yes.disabled = false; }
    finally { busy = false; show(); }
  }, "p", { disabled: true, id: "rd-yes" });
  const m = modal("Deliver this order again?", el("p", { class: "cxwho" }, el("b", {}, label(o)), o.arrangement ? " \u00b7 " + plain(o.arrangement) : ""),
    el("div", { class: "cxsec" }, el("b", {}, "Why?"), chips, note),
    el("div", { class: "ewg" }, el("label", { class: "edl" }, el("span", {}, "Day"), day), el("label", { class: "edl" }, el("span", {}, "Time"), win)), times,
    buyer && el("label", { class: "cxtick" }, tell, el("span", {}, "Tell the buyer when it is delivered")),
    list, hint,
    el("div", { class: "acts" }, yes, B("No, go back", () => m.remove(), "q")));
  says();
}
async function putBack(o, sure) {
  if (!sure && !await ask(`Put this order back?\n\n${label(o)} returns to where it was before it was cancelled, with its driver if it had one. Messages that were stopped wait again.`, "Yes, put it back")) return;
  if (busy) return; busy = true; show();
  try {
    const r = await call("dash_uncancel", { p_order: o.id });
    await Promise.all([refresh(), route.order && loadDetail()]);
    if (detail) detail.line = feedLine(detail.id);
    toast(`Put back: ${label(o)}. It is \u201c${ST[r.status] || r.status}\u201d again.`);
  }
  catch (e) { toast("Not put back: " + e.message, true); }
  finally { busy = false; show(); }
}

// ------------------------------------------------------------------------- Change the delivery address (059)
// Owner 2026-12-09: "sometime a customer calls us to change the delivery address ... allow me to edit an order in
// bloomdesk". One box: who it is for, their phone, the address (street box suggests addresses from Google, which also
// gives the map pin), what follows from the change, one Save. A Shopify order is changed in Shopify too by the shop
// PC; Hana cannot be changed from here, and Bloom Desk keeps the new address on its own.
const edCan = o => o.fulfil === "delivery" && !["delivered", "cancelled"].includes(o.status);
function editSays(o, moved, pick) {      // [sentence, is a warning]
  const d = o.delivery, drv = d && d.driver ? d.driver.split(" ")[0] : "";
  return [
    ["Bloom Desk, the driver app, the map and Burq use the new details from now on.", false],
    noSrc(o) ? null : o.source === "shopify" ? ["Shopify gets the new address too, within a minute or two.", false]
      : ["Hana keeps the old address: it cannot be changed from here. Change it in Hana too." + (o.channel === "wire" ? " The wire service is not told." : ""), true],
    shopHas(o) ? [`${drv || "The driver"} has this stop${o.status === "out" ? " and is on the way" : ""}. The driver app shows the new address at its next refresh: tell ${drv || "the driver"}.`, o.status === "out"] : null,
    burqLive(o) && open_(o) ? ["A Burq courier is already booked with the OLD address. Change or cancel it in Burq (app.burqup.com).", true] : null,
    moved && pick && pick.miles != null ? [`The new address is ${pick.miles} miles from the shop${pick.fee ? ` (delivery price for that distance: $${pick.fee})` : ""}. The order's delivery fee is not changed.`, false]
      : moved ? ["The order's delivery fee is not changed.", false] : null,
    moved && !pick ? ["Typed by hand, so it has no map pin yet. Pick the address from the list under the street box to put it on the map.", true] : null,
    ["Nobody is messaged about this.", false]].filter(Boolean);
}
function editToBox(o) {
  const r = o.recipient || {}, cut = String(r.address || "").indexOf(", ");
  const was = { name: r.name || "", phone: r.phone ? phoneNice(r.phone) : "", street: cut < 0 ? r.address || "" : r.address.slice(0, cut), apt: cut < 0 ? "" : r.address.slice(cut + 2),
    city: r.city || "", state: r.state || "MD", zip: String(r.zip || "").slice(0, 5) };
  const f = Object.assign({}, was), norm = v => String(v || "").trim().replace(/\s+/g, " ").toLowerCase(), digits = v => String(v || "").replace(/\D/g, "").slice(-10);
  const place = x => [x.street, x.city, x.state, x.zip].map(norm).join("|");
  let pick = null, sess = "", seq = 0, timer = 0, off = false, picked = "";
  const moved = () => place(f) !== place(was) || norm(f.apt) !== norm(was.apt);
  const changed = () => moved() || norm(f.name) !== norm(was.name) || digits(f.phone) !== digits(was.phone);
  const wrong = () => !f.name.trim() ? "Type who the flowers are for." : f.street.trim().length < 3 ? "Type the street address." : !f.city.trim() ? "Type the city."
    : !/^[A-Za-z]{2}$/.test(f.state.trim()) ? "The state is two letters, like MD." : !/^\d{5}$/.test(f.zip.trim()) ? "The ZIP is five digits." : f.phone.trim() && !usPhone(f.phone) ? "That phone number does not look right." : "";
  const list = el("ul", { class: "cxlist" }), hint = el("small", { class: "sub", id: "ed-hint" }), sugg = el("div", { class: "sugg", role: "listbox", "aria-label": "Addresses" });
  sugg.hidden = true;
  const says = () => {
    if (pick && pick.key !== place(f)) pick = null;                       // the picked address was changed by hand: its pin no longer fits
    list.replaceChildren(...editSays(o, moved(), pick).map(([s, bad]) => el("li", { class: bad ? "bad" : "" }, s)));
    const w = wrong(); hint.textContent = !changed() ? "Nothing is changed yet." : w; save.disabled = !changed() || !!w;
  };
  const box = (key, label, more, wide) => { const i = el("input", Object.assign({ class: "in", id: "ed-" + key, value: f[key], "aria-label": label, oninput: e => { f[key] = e.target.value; if (key === "street") search(); says(); } }, more));
    return [el("label", { class: "edl" + (wide ? " wide" : "") }, el("span", {}, label), key === "street" ? el("div", { class: "edw" }, i, sugg) : i), i]; };
  const put = (key, v) => { f[key] = v; ins[key].value = v; };
  const session = () => sess || (sess = (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(16).slice(2)).slice(0, 36));
  const choose = async p => {
    const my = ++seq; sugg.hidden = true; put("street", p.main); picked = p.main; says();
    try {
      const a = await rpc("dash_addr_pick", { p_place: p.id, p_session: session() }); sess = "";
      if (my !== seq || !a || a.off || a.error || !(a.street || a.name || a.city)) return;
      const line = a.street || a.name || p.main;
      put("street", line); picked = line; if (a.city) put("city", a.city); if (a.state) put("state", a.state); if (a.zip) put("zip", a.zip);
      pick = a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng, miles: a.miles, fee: a.fee, key: place(f) } : null;
      says();
    } catch (e) { /* the address can always be typed by hand */ }
  };
  const search = () => {
    clearTimeout(timer);
    const q = f.street.trim();
    if (off || q.length < 4 || q === picked) { sugg.hidden = true; return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const a = await rpc("dash_addr_suggest", { p_q: q, p_session: session() });
        if (!a || my !== seq) return;
        if (a.off) { off = true; return; }
        if (!(a.list || []).length || document.activeElement !== ins.street) { sugg.hidden = true; return; }
        sugg.replaceChildren(...a.list.map(p => el("button", { type: "button", class: "sopt", role: "option", onpointerdown: e => e.preventDefault(), onclick: () => choose(p) },
          el("span", { class: "grow" }, el("span", { class: "amain" }, p.main), el("small", { class: "sub" }, p.rest)))), el("small", { class: "sub gattr" }, "powered by Google"));
        sugg.hidden = false;
      } catch (e) { /* typed by hand */ }
    }, 200);
  };
  const save = B("Save the new details", async () => {
    if (busy || wrong() || !changed()) return;
    busy = true; save.disabled = true;
    try {
      await call("dash_order_edit", { p_order: o.id, p_to: Object.assign({ name: f.name.trim(), phone: f.phone.trim(), street: f.street.trim(), apt: f.apt.trim(), city: f.city.trim(), state: f.state.trim().toUpperCase(), zip: f.zip.trim() },
        pick ? { lat: pick.lat, lng: pick.lng } : {}) });
      m.remove();
      await Promise.all([refresh(), route.order && loadDetail()]);
      if (detail) detail.line = feedLine(detail.id);
      toast("Changed: " + label(o) + (noSrc(o) ? "" : o.source === "shopify" ? ". Shopify follows in a minute or two." : ". Hana still has the old address."));
    }
    catch (e) { toast("Not changed: " + e.message, true); save.disabled = false; }
    finally { busy = false; show(); }
  }, "p", { disabled: true, id: "ed-save" });
  const ins = {}, rows = [["name", "Who it is for", { maxlength: 80 }, 1], ["phone", "Their phone (if you have it)", { maxlength: 20, inputmode: "tel" }, 1],
    ["street", "Street address", { maxlength: 100, autocomplete: "off", onblur: () => setTimeout(() => { sugg.hidden = true; }, 180) }, 1], ["apt", "Apt, unit or room", { maxlength: 40 }],
    ["city", "City", { maxlength: 60 }], ["state", "State", { maxlength: 2 }], ["zip", "ZIP", { maxlength: 5, inputmode: "numeric" }]].map(([k, lab, more, wide]) => { const [node, i] = box(k, lab, more, wide); ins[k] = i; return node; });
  const m = modal("Change the delivery details", el("p", { class: "cxwho" }, el("b", {}, label(o)), o.arrangement ? " \u00b7 " + plain(o.arrangement) : ""),
    el("div", { class: "edg" }, rows), list, hint,
    el("div", { class: "acts" }, save, B("No, leave it", () => m.remove(), "q")));
  says();
}

// ------------------------------------------------------------------------- Change the day and time (060)
// Owner 2026-12-09: "Yes, add the day". Delivery and pickup orders that are not delivered or cancelled. Bloom Desk
// keeps the new day by itself: neither Shopify (the day cannot be changed on an order) nor Hana can be told.
// The DAY cannot change while the order is on its way or a shop driver has it on a route; the time always can.
const edwCan = o => !["delivered", "cancelled"].includes(o.status);
function whenSays(o, dayMoved) {      // [sentence, is a warning]
  const d = o.delivery, drv = d && d.driver ? d.driver.split(" ")[0] : "";
  return [
    ["Today, Orders, Deliveries and the prep sheet show it on the new day and time.", false],
    o.customer ? ["The buyer is not messaged. Their tracking page shows the new day: tell them yourself if they did not ask for it.", false] : null,
    noSrc(o) ? null : o.source === "shopify" ? ["Shopify keeps the old day (the day on a Shopify order cannot be changed), so Card Studio and Ribbon Studio still list it under the old day.", true]
      : ["Hana keeps the old day: change it in Hana too." + (o.channel === "wire" ? " The wire service is not told." : ""), true],
    !dayMoved && shopHas(o) ? [`${drv || "The driver"} has this stop: tell ${drv || "the driver"} about the new time.`, false] : null,
    burqLive(o) && open_(o) ? ["A Burq courier is already booked. This does NOT change the courier: change or cancel it in Burq (app.burqup.com).", true] : null].filter(Boolean);
}
function editWhenBox(o) {
  const pick = o.fulfil === "pickup", was = { date: o.due_date || "", win: o.due_window || "" }, f = Object.assign({}, was);
  const norm = v => String(v || "").trim().replace(/\s+/g, " ").toLowerCase(), drv = o.delivery && o.delivery.driver ? o.delivery.driver.split(" ")[0] : "the driver";
  const dayMoved = () => f.date !== was.date, changed = () => dayMoved() || norm(f.win) !== norm(was.win);
  const wrong = () => !/^\d{4}-\d{2}-\d{2}$/.test(f.date) ? "Pick a day." : f.date < home.today ? "That day is already past."
    : dayMoved() && o.status === "out" ? "It is on its way: take that step back first, then change the day."
    : dayMoved() && shopHas(o) ? `${drv} has this stop on a route. Take it back from ${drv} first (in the Delivery box), then change the day.` : "";
  const list = el("ul", { class: "cxlist" }), hint = el("small", { class: "sub", id: "ew-hint" });
  const says = () => {
    list.replaceChildren(...whenSays(o, dayMoved()).map(([s, bad]) => el("li", { class: bad ? "bad" : "" }, s)));
    const w = wrong(); hint.textContent = !changed() ? "Nothing is changed yet." : w; hint.className = "sub" + (changed() && w ? " bad" : ""); save.disabled = !changed() || !!w;
    for (const c of chips.children) c.setAttribute("aria-pressed", String(norm(c.dataset.v) === norm(f.win)));
  };
  const day = el("input", { class: "in", type: "date", id: "ew-date", value: f.date, min: home.today, "aria-label": (pick ? "Pickup" : "Delivery") + " day", oninput: e => { f.date = e.target.value; says(); } });
  const win = el("input", { class: "in", id: "ew-win", value: f.win, maxlength: 40, placeholder: pick ? "Any time" : "Any time, or type one (2pm - 4pm)", "aria-label": "Time", oninput: e => { f.win = e.target.value; says(); } });
  const chips = el("div", { class: "chips", role: "group", "aria-label": "Common times" }, [""].concat(N_TIMES[pick ? "pickup" : "delivery"].filter(Boolean)).map(v => el("button", { class: "chip", type: "button", "aria-pressed": "false", "data-v": v,
    onclick: () => { f.win = v; win.value = v; says(); } }, v || "Any time")));
  const save = B("Save the new day", async () => {
    if (busy || wrong() || !changed()) return;
    busy = true; save.disabled = true;
    try {
      await call("dash_order_when", { p_order: o.id, p_date: f.date, p_window: f.win.trim() });
      m.remove();
      await Promise.all([refresh(), route.order && loadDetail()]);
      if (detail) detail.line = feedLine(detail.id);
      toast(`Changed: ${label(o)}. Now ${dayLabel(f.date)}${f.win.trim() ? " \u00b7 " + f.win.trim() : ""}.` + (o.source === "shopify" || noSrc(o) ? "" : " Hana still has the old day."));
    }
    catch (e) { toast("Not changed: " + e.message, true); save.disabled = false; }
    finally { busy = false; show(); }
  }, "p", { disabled: true, id: "ew-save" });
  const m = modal(pick ? "Change the pickup day" : "Change the delivery day", el("p", { class: "cxwho" }, el("b", {}, label(o)), o.arrangement ? " \u00b7 " + plain(o.arrangement) : ""),
    el("div", { class: "ewg" }, el("label", { class: "edl" }, el("span", {}, "Day"), day), el("label", { class: "edl" }, el("span", {}, "Time"), win)), chips, list, hint,
    el("div", { class: "acts" }, save, B("No, leave it", () => m.remove(), "q")));
  says();
}

// ------------------------------------------------------------------------- Edit the rest of an order (061)
// Owner 2026-12-10: "i should be able to edit anything else, including the arrangement image or link". The
// arrangement's name, picture and link, the items (name + how many), the card message, the instructions and the
// sympathy mark. Bloom Desk keeps them by itself: Shopify and Hana are not told. Money is not edited here.
// The picture has to be one from the shop's website (it is shown to the customer too); the link may be any https page.
const EM_PARTS = { name: "arrangement name", image: "picture", link: "link", items: "items", card: "card message", instr: "instructions", tone: "sympathy mark" };
const emCan = o => o.status !== "cancelled";
const emPicOk = u => u.length <= 500 && /^https:\/\/(cdn\.shopify\.com|bloomingtreasure\.com|www\.bloomingtreasure\.com)\/[^\s"'<>\\]+$/.test(u);
const emLinkOk = u => u.length <= 500 && /^https:\/\/[^\s"'<>\\]{4,}$/.test(u);
function moreSays(o, ch) {      // [sentence, is a warning]; ch = the parts that are changed
  const src = o.source === "shopify" ? "Shopify" : "Hana", seen = ["name", "image", "items"].filter(k => k in ch).map(k => EM_PARTS[k]);
  return [
    ["Bloom Desk, the prep sheet and the driver app show the new details at once.", false],
    o.customer ? ["The buyer is not messaged." + (seen.length ? ` Their tracking page and later emails show the new ${seen.join(", ")}.` : ""), false] : null,
    noSrc(o) ? null : [`${src} is not changed from here: it keeps what it has.` + (o.channel === "wire" ? " The wire service is not told." : ""), true],
    "items" in ch && isInv(o) ? ["Prices and the total stay as they are. The invoice itself is not changed.", false] : "items" in ch && !isAgain(o) ? [`Prices and the total stay as they are. A different price is charged or refunded in ${src}.`, true] : null,
    "card" in ch ? ["To write the card, press “Write it in Card Studio” on this order afterwards (shop PC). Card Studio's own list does not have this message until then.", true] : null,
    "tone" in ch ? [ch.tone === "quiet" ? "Sympathy: messages use plain wording, and no review reminder or review text is sent." : "No longer marked sympathy: messages use the usual wording.", false] : null].filter(Boolean);
}
function editMoreBox(o, focus) {
  const x = o.detail || {}, one = v => String(v || "").trim().replace(/\s+/g, " "), lines = v => String(v || "").replace(/\r/g, "").trim();
  const was = { name: one(o.arrangement), image: String(o.image || "").trim(), link: String(x.product_url || "").trim(), card: lines(x.card), instr: lines(o.instructions), tone: o.tone === "quiet" ? "quiet" : "warm",
    items: (Array.isArray(x.items) ? x.items : []).map(it => ({ name: one(it.name), qty: Number(it.qty) || 1, amount: it.amount })) };
  const f = Object.assign({}, was, { items: was.items.map(it => Object.assign({}, it)) });
  const itemKey = xs => JSON.stringify(xs.filter(it => one(it.name)).map(it => [one(it.name), Number(it.qty) || 0]));
  const changes = () => { const s = {};
    if (one(f.name) !== was.name) s.name = one(f.name);
    if (f.image.trim() !== was.image) s.image = f.image.trim();
    if (f.link.trim() !== was.link) s.link = f.link.trim();
    if (itemKey(f.items) !== itemKey(was.items)) s.items = f.items.filter(it => one(it.name)).map(it => { const r = { name: one(it.name), qty: Number(it.qty) || 0 }; if (it.amount != null && it.amount !== "") r.amount = it.amount; return r; });
    if (lines(f.card) !== was.card) s.card = lines(f.card);
    if (lines(f.instr) !== was.instr) s.instr = lines(f.instr);
    if (f.tone !== was.tone) s.tone = f.tone;
    return s; };
  const wrong = () => !one(f.name) ? "The arrangement needs a name."
    : f.image.trim() && !emPicOk(f.image.trim()) ? "The picture has to be one from bloomingtreasure.com: pick an arrangement above, or paste a picture's address from the website."
    : f.link.trim() && !emLinkOk(f.link.trim()) ? "The link has to start with https://"
    : f.items.some(it => one(it.name) && !(it.qty >= 1 && it.qty <= 99)) ? "How many of each item has to be 1 to 99."
    : lines(f.card).length > 1500 ? "The card message is too long." : lines(f.instr).length > 1000 ? "The instructions are too long." : "";
  const list = el("ul", { class: "cxlist" }), hint = el("small", { class: "sub", id: "em-hint" });
  const says = () => { const s = changes(), n = Object.keys(s).length, w = wrong();
    list.replaceChildren(...moreSays(o, s).map(([t, bad]) => el("li", { class: bad ? "bad" : "" }, t)));
    hint.textContent = !n ? "Nothing is changed yet." : w; hint.className = "sub" + (n && w ? " bad" : ""); save.disabled = !n || !!w; };
  // the arrangement: its name (typing lists the store's arrangements; picking one fills name, picture and link)
  const sugg = el("div", { class: "sugg", role: "listbox", "aria-label": "Arrangements from the store" }), thumbBox = el("div", { class: "emthumb" });
  const drawPic = () => { const u = f.image.trim(), ok = u && emPicOk(u);
    thumbBox.replaceChildren(ok ? el("img", { src: u + (u.includes("?") ? "&" : "?") + "width=240", alt: "" }) : el("small", {}, u ? "Not from the shop's website" : "No picture"));
    rm.hidden = !u; };
  const pickArr = p => { sugg.hidden = true; f.name = p.t; name.value = p.t;
    if (!p.plain) { const pic = String(p.i || "").replace(/[?&]width=\d+$/, ""); if (pic && emPicOk(pic)) { f.image = pic; image.value = pic; }
      if (p.h) { f.link = "https://bloomingtreasure.com/products/" + p.h; link.value = f.link; } }
    drawPic(); says(); };
  const openSugg = () => { const found = catFind(f.name); if (!found.length) { sugg.hidden = true; return; }
    sugg.replaceChildren(...found.map(p => el("button", { type: "button", class: "sopt", role: "option", onpointerdown: e => e.preventDefault(), onclick: () => pickArr(p) },
      p.i ? el("img", { src: p.i, alt: "", width: 40, height: 40, loading: "lazy" }) : el("span", { class: "noimg" }), el("span", { class: "grow" }, p.t))));
    sugg.hidden = false; };
  const name = el("input", { class: "in", id: "em-name", value: f.name, maxlength: 120, autocomplete: "off", "aria-label": "Arrangement name", placeholder: "Type 3 letters to find one of the store's arrangements",
    oninput: e => { f.name = e.target.value; openSugg(); says(); }, onblur: () => setTimeout(() => { sugg.hidden = true; }, 160) });
  const image = el("input", { class: "in", id: "em-image", value: f.image, maxlength: 500, autocomplete: "off", inputmode: "url", "aria-label": "Picture address", placeholder: "Picture address from bloomingtreasure.com",
    oninput: e => { f.image = e.target.value; drawPic(); says(); } });
  const rm = B("Remove picture", () => { f.image = ""; image.value = ""; drawPic(); says(); }, "s q");
  const link = el("input", { class: "in", id: "em-link", value: f.link, maxlength: 500, autocomplete: "off", inputmode: "url", "aria-label": "Link to the arrangement", placeholder: "https://…", oninput: e => { f.link = e.target.value; says(); } });
  // the items: how many + name (prices stay as they came)
  const itemsBox = el("div", { class: "emitems", id: "em-items" });
  const drawItems = () => itemsBox.replaceChildren(...f.items.map((it, i) => el("div", { class: "emit" },
      el("span", { class: "emq" }, el("button", { type: "button", "aria-label": "One less of item " + (i + 1), onclick: () => { it.qty = Math.max(1, (Number(it.qty) || 1) - 1); drawItems(); says(); } }, "\u2212"), el("b", {}, String(it.qty)),
        el("button", { type: "button", "aria-label": "One more of item " + (i + 1), onclick: () => { it.qty = Math.min(99, (Number(it.qty) || 1) + 1); drawItems(); says(); } }, "+")),
      el("input", { class: "in", value: it.name, maxlength: 120, "aria-label": "Item " + (i + 1), placeholder: "Item", oninput: e => { it.name = e.target.value; says(); } }),
      el("button", { type: "button", class: "emx", "aria-label": "Remove item " + (i + 1), onclick: () => { f.items.splice(i, 1); drawItems(); says(); } }, "\u2715"))),
    B("+ Add an item", () => { f.items.push({ name: "", qty: 1 }); drawItems(); const ins = itemsBox.querySelectorAll("input"); ins[ins.length - 1].focus(); }, "s q", { id: "em-add" }));
  const card = el("textarea", { class: "in", id: "em-card", rows: 4, maxlength: 1500, "aria-label": "Card message", placeholder: "No card message", oninput: e => { f.card = e.target.value; says(); } }, f.card);
  const instr = el("textarea", { class: "in", id: "em-instr", rows: 3, maxlength: 1000, "aria-label": "Instructions", placeholder: "No instructions", oninput: e => { f.instr = e.target.value; says(); } }, f.instr);
  const tone = el("input", { type: "checkbox", id: "em-tone", onchange: e => { f.tone = e.target.checked ? "quiet" : "warm"; says(); } });
  tone.checked = f.tone === "quiet";
  const save = B("Save the changes", async () => {
    const s = changes();
    if (busy || wrong() || !Object.keys(s).length) return;
    busy = true; save.disabled = true;
    try {
      await call("dash_order_more", { p_order: o.id, p_set: s });
      m.remove();
      await Promise.all([refresh(), route.order && loadDetail()]);
      if (detail) detail.line = feedLine(detail.id);
      toast(`Changed: ${label(o)} (${Object.keys(s).map(k => EM_PARTS[k]).join(", ")}).` + ("card" in s ? " To write it: Write it in Card Studio, on the order." : ""));
    }
    catch (e) { toast("Not changed: " + e.message, true); save.disabled = false; }
    finally { busy = false; show(); }
  }, "p", { disabled: true, id: "em-save" });
  const lab = (text, ...kids) => el("label", { class: "edl" }, el("span", {}, text), kids);
  const m = modal("Edit this order", el("p", { class: "cxwho" }, el("b", {}, label(o))),
    el("div", { class: "emg" },
      el("div", { class: "edl edw" }, el("span", {}, "Arrangement"), name, sugg),
      el("div", { class: "edl" }, el("span", {}, "Picture (the customer sees it too)"), el("div", { class: "empic" }, thumbBox, el("div", { class: "grow" }, image, rm))),
      lab("Link (opens when the picture is clicked; staff only)", link),
      el("div", { class: "edl" }, el("span", {}, "Items"), itemsBox),
      lab("Card message", card), lab(o.fulfil === "pickup" ? "Instructions" : "Delivery instructions", instr),
      el("label", { class: "cxtick" }, tone, el("span", {}, "Sympathy order"))),
    list, hint, el("div", { class: "acts" }, save, B("No, leave it", () => m.remove(), "q")));
  m.classList.add("mwide"); sugg.hidden = true; drawItems(); drawPic(); says(); catLoad();
  const go = focus && m.querySelector("#em-" + focus);
  if (go) { go.scrollIntoView({ block: "center" }); if (go.matches("input,textarea")) go.focus({ preventScroll: true }); }
}

const CAME_PICK = [["", ""], ["gads", "Google Ads"], ["google", "Google search"], ["gbp", "Google Maps / Business listing"], ["ai", "ChatGPT / AI"], ["social", "Instagram / Facebook"],
  ["referral", "Friend or family"], ["repeat", "Repeat customer"], ["driveby", "Drove by / saw the shop"], ["other", "Other"]];
async function loadCame(id) {
  let r = null; try { r = await call("dash_came_get", { p_order: id }) || {}; } catch (e) { /* the block just stays away */ }
  if (!drawer.came || drawer.came.id !== id) return;
  drawer.came = { id, r }; if (r && route.order === id && !typing()) drawer();
}
async function setCame(o, v) {
  try { const r = await call("dash_came", { p_order: o.id, p_came: v }); drawer.came = { id: o.id, r }; srcOf[o.id] = r.came || null; toast(v ? "Saved: " + CAME[v][1] : "Back to the automatic answer"); AD.dirty = true; show(); }
  catch (e) { toast(e.message, true); }
}

// ------------------------------------------------------------------------------------------ Customers
const C = { q: "", sort: "recent", rows: [], total: 0, repeat: 0 };
async function loadCustomers(more) {
  try { const digits = C.q.replace(/\D/g, ""), r = await call("dash_customers", { p_q: { q: /^[\d\s().+-]{7,}$/.test(C.q) ? digits.slice(-10) : C.q, sort: C.sort, limit: 60, offset: more ? C.rows.length : 0 } });
    C.rows = more ? C.rows.concat(r.rows) : r.rows; C.total = r.total; C.repeat = r.repeat; } catch (e) { toast(e.message, true); }
  if (route.view === "customers") views.customers.update();
}
views.customers = { title: "Customers", mount(box) {
  this.out = el("div", { class: "view", style: "padding:0" });
  box.append(el("h1", {}, "Customers"), el("div", { class: "row" },
    el("input", { class: "in grow", type: "search", value: C.q, placeholder: "Name, phone or email", "aria-label": "Search customers", oninput: e => { C.q = e.target.value.trim(); clearTimeout(this.t); this.t = setTimeout(() => loadCustomers(), 350); } }),
    select([["recent", "Most recent first"], ["spent", "Biggest spenders"], ["orders", "Most orders"], ["name", "A to Z"]], C.sort, v => { C.sort = v; loadCustomers(); }, "Sort")),
    el("p", { class: "sub" }, "People who ordered on the website or by phone. Walk-in sales and wire orders have no customer record."), this.out);
  loadCustomers();
}, update() {
  this.out.replaceChildren(el("div", { class: "sub" }, `${C.total} customer${C.total === 1 ? "" : "s"} · ${C.repeat} ordered more than once`),
    C.rows.length && PHONE.matches ? el("div", { class: "olist" }, C.rows.map(c => prow("crow", () => openCustomer(c.id), c.name || "No name", money(c.spent),
      [phoneNice(c.phone), c.email].filter(Boolean).join(" · ") || "No contact details", `${c.orders} order${c.orders === 1 ? "" : "s"} · ${fmtDate(c.last)}`, c.sms && "Texts OK")))
    : C.rows.length ? el("div", { class: "wrap" }, el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, ["Customer", "Contact", "Orders", "Spent", "Last order"].map((h, i) => el("th", { class: i === 2 || i === 3 ? "num" : "" }, h)))),
      el("tbody", {}, C.rows.map(c => el("tr", { tabindex: 0, onclick: () => openCustomer(c.id) },
        el("td", {}, c.name || "No name", c.sms && el("small", {}, "texts OK")), el("td", {}, phoneNice(c.phone), el("small", {}, c.email || "")),
        el("td", { class: "num" }, c.orders), el("td", { class: "num" }, money(c.spent)), el("td", {}, fmtDate(c.last))))))) : el("div", { class: "card empty" }, "No customers match."),
    C.rows.length < C.total && el("div", { class: "row" }, B("Show more", () => loadCustomers(true), "q")));
} };
function customerDrawer() {
  if (!cust || cust.id !== route.customer) {
    drawerBox.replaceChildren(el("div", { class: "scrim", onclick: closeDrawer }), el("aside", { class: "drawer" }, el("div", { class: "center" }, "Opening…")));
    call("dash_customer", { p_customer: route.customer }).then(c => { cust = c; drawer(); }).catch(e => { toast(e.message, true); closeDrawer(); });
    return;
  }
  const c = cust, live = c.orders.filter(o => o.status !== "cancelled"), spent = live.reduce((a, o) => a + Number(o.total || 0), 0);
  const sec = (title, ...kids) => el("section", { class: "sec" }, el("h3", {}, title), kids);
  drawerBox.replaceChildren(el("div", { class: "scrim", onclick: closeDrawer }), el("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": "Customer " + (c.name || "") },
    el("header", {}, el("div", { class: "row" }, el("h2", {}, c.name || "Customer"), el("button", { class: "x", type: "button", "aria-label": "Close", onclick: closeDrawer }, icon("close", 20))),
      el("div", { class: "stats" }, [[live.length, "Orders"], [money(spent), "Spent"], [live.length ? money(spent / live.length) : "", "Average"], [fmtDate(c.since), "First seen"]].map(([v, l]) => el("div", { class: "stat" }, el("b", { style: "font-size:1.15rem" }, v), el("span", {}, l))))),
    el("div", { class: "body" },
      sec("Contact", el("div", { class: "acts" }, c.phones.map(p => el("a", { class: "btn s q", href: "tel:" + p }, icon("phone", 15), " " + phoneNice(p))), c.emails.map(e => el("a", { class: "btn s q", href: "mailto:" + e }, e))),
        el("small", { class: "sub" }, c.phones.length ? (c.sms_updates ? "Order-update texts: yes." : "Order-update texts: no answer or said no.") + " Offers by text: " + (c.sms_marketing ? "yes." : "never asked.") : "No mobile number on file.")),
      c.recipients.length ? sec("Sends flowers to", el("div", { class: "tags" }, c.recipients.map(n => el("span", { class: "tag q" }, n)))) : null,
      sec("Orders", c.orders.map(o => el("div", { class: "tk", role: "button", tabindex: 0, onclick: () => go(route.view, "/o/" + o.id) }, el("div", { class: "tags" }, chTag(o), stPill(o), el("span", { class: "when" }, fmtDate(o.due_date || o.placed_at))),
        el("b", {}, o.arrangement || "Order"), el("small", {}, [who(o) && "For " + who(o), ordNo(o.order), money(o.total)].filter(Boolean).join(" · "))))),
      c.messages.length ? sec("Messages", el("ul", { class: "tl" }, c.messages.map(g => el("li", {}, el("time", {}, fmtStamp(g.sent_at || g.send_after)), el("span", {}, (MSG[g.template] || g.template) + " · " + (MSG_STATE[g.state] || g.state) + " · " + ordNo(g.order)))))) : null,
      c.consents.length ? sec("Text permission history", el("ul", { class: "tl" }, c.consents.map(k => el("li", {}, el("time", {}, fmtStamp(k.at)), el("span", {}, (k.state === "granted" ? "Yes" : "No") + " to " + (k.purpose === "marketing" ? "offers" : "order updates"), el("small", { class: "sub" }, " · " + k.source)))))) : null)));
}

// ------------------------------------------------------------------------------------------ Messages
const M = { state: "", rows: null };
views.messages = { title: "Messages", mount(box) {
  this.ctl = el("div"); this.out = el("div");
  box.append(el("h1", {}, "Messages to customers"), el("p", { class: "sub" }, home.mode === "live" ? "Emails and texts the system sends about each order." :
    "Record-only: nothing here has been sent. This is what customers WOULD have received, so you can check it before going live."), this.ctl, this.out);
  this.load();
}, async load() { try { M.rows = await call("dash_messages", { p_q: { state: M.state } }); } catch (e) { toast(e.message, true); } this.update(); },
update() {
  this.ctl.replaceChildren(chipRow([["", "All"], ...Object.entries(MSG_STATE).filter(([k]) => k !== "held")], () => M.state, v => { M.state = v; this.load(); }));
  this.out.replaceChildren(!M.rows ? el("div", { class: "center" }, "Loading…") : !M.rows.length ? el("div", { class: "card empty" }, "No messages.") :
    PHONE.matches ? el("div", { class: "olist" }, M.rows.map(g => prow("mrow", () => openOrder(g.order_id), MSG[g.template] || g.template, MSG_STATE[g.state] || g.state,
      [g.buyer, ordNo(g.order)].filter(Boolean).join(" · "), fmtStamp(g.sent_at || g.send_after), g.error))) :
    el("div", { class: "wrap" }, el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, ["When", "Message", "Buyer", "Order", "State"].map(h => el("th", {}, h)))),
      el("tbody", {}, M.rows.map(g => el("tr", { tabindex: 0, onclick: () => openOrder(g.order_id) }, el("td", {}, fmtStamp(g.sent_at || g.send_after)), el("td", {}, MSG[g.template] || g.template),
        el("td", {}, g.buyer || "—"), el("td", {}, el("span", { class: "tag " + g.order_channel }, CH[g.order_channel]), " " + ordNo(g.order)), el("td", {}, MSG_STATE[g.state] || g.state, g.error && el("small", {}, g.error))))))));
} };

// ------------------------------------------------------------------------------------------ Reports (owner)
const R = { range: "30", from: "", to: "", cmp: "prev", measure: "total", data: null, prev: null };
const R_OPTS = [["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["mtd", "Month to date"], ["30", "Last 30 days"], ["60", "Last 60 days"], ["90", "Last 90 days"], ["365", "Last 12 months"], ["custom", "Custom dates"]];
const R_CMP = [["prev", "Compare: the period before"], ["year", "Compare: same days last year"], ["none", "No comparison"]];
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
const reportRange = () => { const t = home.today, r = R.range;
  if (r === "custom") { let a = R.from || addDays(t, -29), b = R.to || t; if (a > b) [a, b] = [b, a]; if (daysBetween(a, b) > 399) a = addDays(b, -399); return [a, b]; }      // the database adds up 400 days at most
  return r === "today" ? [t, t] : r === "yesterday" ? [addDays(t, -1), addDays(t, -1)] : r === "mtd" ? [t.slice(0, 8) + "01", t] : [addDays(t, 1 - Number(r)), t]; };
const compareRange = (from, to) => R.cmp === "none" ? null : R.cmp === "year" ? [addDays(from, -364), addDays(to, -364)]      // 52 weeks back: the same weekdays
  : [addDays(from, -(daysBetween(from, to) + 1)), addDays(from, -1)];
// Order types in charts: one fixed order and colour each, everywhere (neighbours checked to stay apart for colour-blind eyes).
const CH_ORDER = ["web", "walkin", "phone", "wire"];
const CH_COLOR = { web: "#1baf7a", walkin: "#6250d6", phone: "#eda100", wire: "#2a78d6" };
const sv = (tag, attrs = {}, ...kids) => { const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); }
  n.append(...kids); return n; };
const longDay = (iso, year) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year && { year: "numeric" }) });
const spanText = (a, b) => a === b ? fmtDate(a) : a.slice(0, 4) === b.slice(0, 4) && a.slice(0, 4) === home.today.slice(0, 4) ? fmtDate(a) + " to " + fmtDate(b) : longDay(a, true) + " to " + longDay(b, true);
const shortDay = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
// One small floating box for every chart: rows = [title, [colour or "", label, value], …]; no rows hides it.
function tip(e, rows) {
  let t = document.getElementById("tip"); if (!t) document.body.append(t = el("div", { id: "tip", role: "status" }));
  if (!rows) { t.hidden = true; return; }
  t.replaceChildren(el("b", {}, rows[0]), rows.slice(1).map(([c, l, v]) => el("div", {}, c ? el("i", { style: "background:" + c }) : el("i", { class: "ln" }), el("span", {}, l), el("strong", {}, v))));
  t.hidden = false;
  const box = e.currentTarget.getBoundingClientRect(), r = t.getBoundingClientRect(), px = e.clientX || box.left + box.width / 2, py = e.clientY || box.top;
  t.style.left = Math.min(innerWidth - r.width - 8, Math.max(8, px + 14)) + "px"; t.style.top = Math.max(8, py - r.height - 12) + "px";
}
const hover = rows => ({ onpointerenter: e => tip(e, rows()), onpointermove: e => tip(e, rows()), onpointerleave: e => tip(e), onfocus: e => tip(e, rows()), onblur: e => tip(e) });
// The dates of a report cut into bars: days up to 5 weeks, weeks up to 6 months, months beyond.
function buckets(from, to) {
  const n = daysBetween(from, to) + 1, kind = n <= 35 ? "day" : n <= 190 ? "week" : "month", list = [], at = {};
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const key = kind === "day" ? d : kind === "month" ? d.slice(0, 7) : addDays(d, -((new Date(d + "T12:00:00").getDay() + 6) % 7));
    if (!list.length || list[list.length - 1].key !== key) list.push({ key, from: d, to: d, total: 0, n: 0, by: {} }); else list[list.length - 1].to = d;
    at[d] = list.length - 1;
  }
  return { kind, list, at };
}
function fill(report, from, to) {
  const b = buckets(from, to);
  for (const x of report.days) { const k = b.list[b.at[x.d]]; if (!k) continue; const t = Number(x.total), c = (k.by[x.channel] = k.by[x.channel] || { total: 0, n: 0 });
    c.total += t; c.n += x.n; k.total += t; k.n += x.n; }
  return b;
}
const bucketName = (b, kind) => kind === "day" ? fmtDate(b.from) : kind === "week" ? `${shortDay(b.from)} to ${shortDay(b.to)}` : new Date(b.from + "T12:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" });
const niceTop = v => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
const axisMoney = v => v >= 1000 ? "$" + (v / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "K" : "$" + Math.round(v);
// Stacked columns (one per day / week / month, split by order type) with the comparison period as a thin line on the same scale.
function salesChart(width, cur, prev, m) {
  const val = (x, c) => c ? ((x.by[c] || {})[m] || 0) : x[m], fmt = m === "total" ? money : v => String(Math.round(v));
  const W = Math.max(280, Math.round(width)), H = W < 520 ? 210 : 260, L = 46, Rt = 8, T = 12, B = 26, iw = W - L - Rt, ih = H - T - B, n = cur.list.length;
  const top = niceTop(Math.max(1, ...cur.list.map(x => x[m]), ...(prev ? prev.list.slice(0, n).map(x => x[m]) : [])));
  const y = v => T + ih - ih * v / top, band = iw / n, bw = Math.max(2, Math.min(24, band - (band > 8 ? 4 : 1))), cx = i => L + band * i + band / 2;
  const g = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": (m === "total" ? "Sales" : "Orders") + " over time by order type" });
  for (let i = 0; i <= 4; i++) { const v = top * i / 4;
    g.append(sv("line", { x1: L, x2: W - Rt, y1: y(v), y2: y(v), stroke: i ? "#E7ECE9" : "#C9D2CD", "stroke-width": 1 }),
      sv("text", { x: L - 6, y: y(v) + 3.5, "text-anchor": "end", class: "ax" }, m === "total" ? axisMoney(v) : String(Math.round(v * 10) / 10))); }
  const every = Math.max(1, Math.ceil(n / (W < 520 ? 5 : 10)));
  cur.list.forEach((b, i) => {
    if (i % every === 0 || (n > 1 && i === n - 1 && (n - 1) % every > every / 2)) g.append(sv("text", { x: cx(i), y: H - 8, "text-anchor": "middle", class: "ax" }, cur.kind === "month" ? new Date(b.from + "T12:00:00").toLocaleDateString("en-US", { month: "short" }) : shortDay(b.from)));
    let base = 0; const parts = CH_ORDER.filter(c => val(b, c) > 0);
    parts.forEach((c, j) => { const v = val(b, c), y1 = y(base + v), h = Math.max(1, y(base) - y1 - (j < parts.length - 1 ? 2 : 0)), x = cx(i) - bw / 2, r = Math.min(4, bw / 2, h);
      g.append(j === parts.length - 1 ? sv("path", { d: `M${x} ${y1 + h}V${y1 + r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + r}V${y1 + h}Z`, fill: CH_COLOR[c] })
        : sv("rect", { x, y: y1, width: bw, height: h, fill: CH_COLOR[c] }));
      base += v; });
  });
  if (prev) { const pts = prev.list.slice(0, n).map((b, i) => [cx(i), y(b[m])]);
    if (pts.length > 1) g.append(sv("polyline", { points: pts.map(p => p.join(",")).join(" "), fill: "none", stroke: "#4F5E57", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round", opacity: pts.length > 14 ? .55 : 1 }));
    if (pts.length <= 14) pts.forEach(p => g.append(sv("circle", { cx: p[0], cy: p[1], r: 3.5, fill: "#4F5E57", stroke: "#fff", "stroke-width": 2 }))); }
  cur.list.forEach((b, i) => g.append(sv("rect", { x: L + band * i, y: T, width: band, height: ih, fill: "transparent", class: "hit", tabindex: 0,
    "aria-label": `${bucketName(b, cur.kind)}: ${fmt(b[m])}`,
    ...hover(() => [bucketName(b, cur.kind), ...CH_ORDER.filter(c => val(b, c) > 0).map(c => [CH_COLOR[c], CH[c], fmt(val(b, c))]), ["", "Total", fmt(b[m])],
      ...(prev && prev.list[i] ? [["", "Before: " + bucketName(prev.list[i], prev.kind), fmt(prev.list[i][m])]] : [])]) })));
  return g;
}
// Seven columns, Monday to Sunday: what an average one of those days brings in. One colour (it is one measure); the best day is named.
function weekdayChart(report, from, to) {
  const sum = Array(7).fill(0), cnt = Array(7).fill(0), names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], wd = d => (new Date(d + "T12:00:00").getDay() + 6) % 7;
  for (let d = from; d <= to; d = addDays(d, 1)) cnt[wd(d)]++;
  for (const x of report.days) sum[wd(x.d)] += Number(x.total);
  const avg = sum.map((s, i) => cnt[i] ? s / cnt[i] : 0), best = avg.indexOf(Math.max(...avg)), top = Math.max(1, ...avg);
  const W = 340, H = 170, T = 22, B = 22, ih = H - T - B, band = W / 7, bw = Math.min(24, band - 10);      // drawn at one size, stretched to its card
  const g = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", role: "img", "aria-label": "Average sales by day of the week" });
  g.append(sv("line", { x1: 0, x2: W, y1: T + ih, y2: T + ih, stroke: "#C9D2CD", "stroke-width": 1 }));
  avg.forEach((v, i) => { const h = Math.max(v > 0 ? 2 : 0, ih * v / top), x = band * i + band / 2 - bw / 2, y1 = T + ih - h, r = Math.min(4, h);
    if (h) g.append(sv("path", { d: `M${x} ${y1 + h}V${y1 + r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + r}V${y1 + h}Z`, fill: i === best ? "#0A7A4B" : "#8FD3B1" }));
    g.append(sv("text", { x: band * i + band / 2, y: H - 6, "text-anchor": "middle", class: "ax" }, names[i]));
    if (i === best && v > 0) g.append(sv("text", { x: band * i + band / 2, y: y1 - 6, "text-anchor": "middle", class: "ax strong" }, money(Math.round(v))));
    g.append(sv("rect", { x: band * i, y: 0, width: band, height: H, fill: "transparent", class: "hit", tabindex: 0, "aria-label": `${names[i]}: ${money(v)} on average`,
      ...hover(() => [names[i] + "s", ["", "Average sales", money(v)], ["", "Days counted", String(cnt[i])]]) })); });
  return g;
}
const pct = (a, b) => b ? Math.round(100 * a / b) + "%" : "0%";
function delta(cur, prev, what) {       // "▲ 12% vs the period before": arrow + number + words, never colour alone
  if (prev == null || !isFinite(prev) || prev <= 0) return el("small", { class: "delta" }, what ? "nothing to compare" : "");
  const d = (cur - prev) / prev, flat = Math.abs(d) < 0.005;
  return el("small", { class: "delta " + (flat ? "" : d > 0 ? "up" : "down") }, flat ? "same as " + what : `${d > 0 ? "▲" : "▼"} ${Math.abs(Math.round(d * 100))}% vs ${what}`);
}
// Rows of horizontal bars: [label, value, shown value, small print, colour]
const hbars = (rows, colour) => { const top = Math.max(1, ...rows.map(r => r[1]));
  return el("div", { class: "hbars" }, rows.map(([label, v, shown, note, c, on]) => el(on ? "button" : "div", { class: "hb" + (on ? " go" : ""), type: on && "button", onclick: on }, el("span", { class: "hl" }, label), el("span", { class: "hv" }, shown),
    el("span", { class: "ht" }, el("i", { style: `width:${Math.max(v > 0 ? 1.5 : 0, 100 * v / top)}%;background:${c || colour || "#0A7A4B"}` })), note && el("small", {}, note)))); };
// One whole split in two or more parts, each named with its number
const split = parts => { const all = parts.reduce((a, p) => a + p[1], 0);
  return el("div", { class: "split" }, el("div", { class: "sbar" }, all ? parts.filter(p => p[1] > 0).map(([, v, c]) => el("i", { style: `flex:${v};background:${c}` })) : el("i", { style: "flex:1;background:#E7ECE9" })),
    el("div", { class: "lgd" }, parts.map(([l, v, c]) => el("span", {}, el("i", { style: "background:" + c }), `${l} ${v} (${pct(v, all)})`)))); };
views.reports = { title: "Reports", owner: true, mount(box) {
  this.ctl = el("div", { class: "row rctl" }); this.out = el("div", { class: "view", style: "padding:0" });
  box.append(el("h1", {}, "Reports"), this.ctl, this.out); this.load();
}, async load() {
  R.data = R.prev = null; this.update(); const [from, to] = reportRange(), c = compareRange(from, to);
  try { [R.data, R.prev] = await Promise.all([call("dash_report", { p_from: from, p_to: to }), c ? call("dash_report", { p_from: c[0], p_to: c[1] }) : null]); }
  catch (e) { toast(e.message, true); }
  this.update();
}, update() {
  if (!this.out) return;
  const [from, to] = reportRange(), cr = compareRange(from, to), re = () => this.load();
  const day = k => el("input", { class: "in", type: "date", value: k === "from" ? from : to, max: home.today, "aria-label": k === "from" ? "From" : "To", onchange: e => { R[k] = e.target.value; if (k === "from" && !R.to) R.to = to; if (k === "to" && !R.from) R.from = from; re(); } });
  this.ctl.replaceChildren(select(R_OPTS, R.range, v => { if (v === "custom" && R.range !== "custom") { R.from = from; R.to = to; } R.range = v; re(); }, "Report period"),
    R.range === "custom" && [day("from"), el("span", { class: "sub" }, "to"), day("to")],
    select(R_CMP, R.cmp, v => { R.cmp = v; re(); }, "Compare with"),
    R.range !== "custom" && el("span", { class: "sub" }, spanText(from, to)));
  const r = R.data, p = R.prev; if (!r) return this.out.replaceChildren(el("div", { class: "center" }, "Adding it up…"));
  const what = R.cmp === "year" ? "last year" : "the period before", cur = fill(r, from, to), old = p && cr ? fill(p, cr[0], cr[1]) : null;
  const kpi = (v, label, d) => el("div", { class: "stat kpi" }, el("span", {}, label), el("b", {}, v), d);
  const repeat = x => x.buyers.known ? 100 * x.buyers.repeat / x.buyers.known : null, chOf = (x, c) => x.channels.find(k => k.channel === c) || { n: 0, total: 0 };
  const table = (title, head, rows) => el("div", { class: "card" }, el("h2", {}, title), rows.length ? el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, head.map((h, i) => el("th", { class: i ? "num" : "" }, h)))),
    el("tbody", {}, rows.map(row => el("tr", { style: "cursor:default" }, row.map((v, i) => el("td", { class: i ? "num" : "" }, v)))))) : el("div", { class: "empty" }, "Nothing in these dates."));
  const w = Math.max(280, (this.out.getBoundingClientRect().width || 700) - 30);
  const unit = cur.kind === "day" ? "day" : cur.kind, total = Number(r.total), pt = p ? Number(p.total) : null;
  const types = CH_ORDER.map(c => [c, chOf(r, c), p ? chOf(p, c) : null]).filter(([, a, b]) => a.n || (b && b.n));
  this.out.replaceChildren(
    el("div", { class: "stats" },
      kpi(money(total), "Sales", p && delta(total, pt, what)), kpi(r.orders.toLocaleString("en-US"), "Orders", p && delta(r.orders, p.orders, what)),
      kpi(r.orders ? money(total / r.orders) : "—", "Average order", p && r.orders ? delta(total / r.orders, p.orders ? pt / p.orders : null, what) : null),
      kpi(repeat(r) == null ? "—" : Math.round(repeat(r)) + "%", "Buyers who ordered before", p && repeat(p) != null && repeat(r) != null ? el("small", { class: "delta" }, `${Math.round(repeat(p))}% ${what}`) : null)),
    el("div", { class: "card chart" },
      el("div", { class: "row" }, el("h2", {}, (R.measure === "total" ? "Sales" : "Orders") + ` by ${unit}`), el("div", { class: "grow" }),
        chipRow([["total", "Sales"], ["n", "Orders"]], () => R.measure, v => R.measure = v)),
      r.orders ? salesChart(w, cur, old, R.measure) : el("div", { class: "empty" }, "No orders in these dates."),
      el("div", { class: "lgd" }, CH_ORDER.map(c => el("span", {}, el("i", { style: "background:" + CH_COLOR[c] }), CH[c])), old && el("span", {}, el("i", { class: "ln" }), R.cmp === "year" ? "Same days last year" : "The period before")),
      el("small", { class: "sub" }, `Counted on the day each order was placed. Cancelled orders are left out.${old ? ` Compared with ${spanText(cr[0], cr[1])}.` : ""}`)),
    el("div", { class: "grid2" },
      el("div", { class: "card" }, el("h2", {}, "By order type"),
        hbars(types.map(([c, a, b]) => [CH[c], Number(a.total), money(a.total), [`${a.n} order${a.n === 1 ? "" : "s"}`, pct(Number(a.total), total) + " of sales", b && Number(b.total) > 0 ? `${Number(a.total) >= Number(b.total) ? "▲" : "▼"} ${Math.abs(Math.round(100 * (Number(a.total) - Number(b.total)) / Number(b.total)))}% vs ${what}` : ""].filter(Boolean).join(" · "), CH_COLOR[c]]))),
      el("div", { class: "card" }, el("h2", {}, "An average day of the week"), r.orders ? weekdayChart(r, from, to) : el("div", { class: "empty" }, "No orders in these dates."),
        el("small", { class: "sub" }, "Sales on an average Monday, Tuesday and so on in these dates.")),
      el("div", { class: "card" }, el("h2", {}, "Average order by type"),
        hbars(types.filter(([, a]) => a.n).map(([c, a]) => [CH[c], Number(a.total) / a.n, money(Number(a.total) / a.n), "", CH_COLOR[c]]))),
      el("div", { class: "card" }, el("h2", {}, "Delivery or pickup"), split([["Delivery", r.fulfil.delivery || 0, "#0A7A4B"], ["Pickup", r.fulfil.pickup || 0, "#8FD3B1"]]),
        el("h2", { style: "margin-top:12px" }, "Who delivered"), split([["Burq courier", r.couriers.burq || 0, "#2a78d6"], ["Our own driver", r.couriers.own || 0, "#eda100"]]),
        el("small", { class: "sub" }, "Only deliveries the Orders tool recorded a driver or courier for.")),
      table("Best sellers", ["Arrangement", "Orders", "Sales"], r.top.map(x => [x.name.length > 58 ? x.name.slice(0, 55) + "…" : x.name, x.n, money(x.total)])),
      el("div", { class: "card" }, el("h2", {}, "Where deliveries go"), r.zips.length ? hbars(r.zips.slice(0, 10).map(x => [x.zip + " " + (x.city || ""), x.n, String(x.n), ""])) : el("div", { class: "empty" }, "Nothing in these dates."))));
} };

// ------------------------------------------------------------------------------------------ Ads (owner)
// What the ads cost (Google's charges by day + the agency's monthly fee) against the sales that can be tied to an ad,
// and where every other sale came from. Same period + compare menus as Reports (they share R). Money on ONE axis.
const AD = { data: null, prev: null, fresh: false, dirty: false, basis: "all" };      // basis: "all" = Google + agency fee, "google" = Google's charges only
const AD_CALLS_FROM = "2026-09-05";      // Google's ad-call records were first read from this day: earlier phone orders cannot be matched to an ad
const SRC_GROUP = [["free", "Found us online, free", "#1baf7a"], ["paid", "Paid ads", "#6250d6"], ["own", "Phone, counter, word of mouth", "#eda100"], ["wire", "Wire services", "#2a78d6"]];
const sumOf = (xs, f) => xs.reduce((a, x) => a + (Number(f(x)) || 0), 0);
const feeOn = (fees, d) => sumOf(fees || [], f => d >= f.from && (!f.to || d <= f.to) ? Number(f.monthly) / new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0).getDate() : 0);
function adsTotals(r) {
  const google = sumOf(r.spend, s => s.cost), fee = Number(r.fee) || 0, paid = r.days.filter(x => PAID.includes(x.came));
  return { google, fee, spent: google + fee, sales: sumOf(paid, x => x.total), n: sumOf(paid, x => x.n), clicks: sumOf(r.spend, s => s.clicks), calls: sumOf(r.spend, s => s.calls), impr: sumOf(r.spend, s => s.impr), all: Number(r.total) || 0,
    // Google's own count: website purchases it credits to the ads, and what people did on the Maps listing after an ad
    gp: sumOf(r.spend, s => (s.x || {}).pn), gpv: sumOf(r.spend, s => (s.x || {}).pv), dir: sumOf(r.spend, s => (s.x || {}).dir), eng: sumOf(r.spend, s => (s.x || {}).eng) + sumOf(r.spend, s => (s.x || {}).ctc) };
}
function adsFill(r, from, to, withFee = true) {
  const b = buckets(from, to); for (const k of b.list) Object.assign(k, { ad: 0, adN: 0, spend: 0, clicks: 0, calls: 0 });
  for (const x of r.days) { const k = b.list[b.at[x.d]]; if (k && PAID.includes(x.came)) { k.ad += Number(x.total); k.adN += x.n; } }
  for (const s of r.spend) { const k = b.list[b.at[s.d]]; if (k) { k.spend += Number(s.cost); k.clicks += s.clicks; k.calls += s.calls; } }
  if (withFee) for (let d = from; d <= to; d = addDays(d, 1)) b.list[b.at[d]].spend += feeOn(r.fees, d);      // the monthly fee, a day's share at a time
  return b;
}
// A number that runs up to its value once, when fresh figures arrive (not for people who asked for less motion).
function countUp(node, to, fmt) {
  if (!isFinite(to) || !AD.fresh || document.visibilityState !== "visible" || matchMedia("(prefers-reduced-motion: reduce)").matches) { node.textContent = fmt(to); return node; }
  const t0 = performance.now(), step = t => { const p = Math.min(1, (t - t0) / 700); node.textContent = fmt(to * (1 - Math.pow(1 - p, 3))); if (p < 1 && node.isConnected) requestAnimationFrame(step); };
  node.textContent = fmt(0); requestAnimationFrame(step); setTimeout(() => { node.textContent = fmt(to); }, 900); return node;
}
// Columns = sales tied to an ad; the line = what the ads cost in the same days. Both are dollars, on one scale.
function adsChart(width, cur) {
  const W = Math.max(280, Math.round(width)), H = W < 520 ? 210 : 260, L = 46, Rt = 8, T = 12, B = 26, iw = W - L - Rt, ih = H - T - B, n = cur.list.length;
  const top = niceTop(Math.max(1, ...cur.list.map(x => Math.max(x.ad, x.spend)))), y = v => T + ih - ih * v / top, band = iw / n, bw = Math.max(2, Math.min(24, band - (band > 8 ? 4 : 1))), cx = i => L + band * i + band / 2;
  const g = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": "Sales from ads and what the ads cost, over time" });
  for (let i = 0; i <= 4; i++) { const v = top * i / 4;
    g.append(sv("line", { x1: L, x2: W - Rt, y1: y(v), y2: y(v), stroke: i ? "#E7ECE9" : "#C9D2CD", "stroke-width": 1 }), sv("text", { x: L - 6, y: y(v) + 3.5, "text-anchor": "end", class: "ax" }, axisMoney(v))); }
  const every = Math.max(1, Math.ceil(n / (W < 520 ? 5 : 10)));
  cur.list.forEach((b, i) => {
    if (i % every === 0 || (n > 1 && i === n - 1 && (n - 1) % every > every / 2)) g.append(sv("text", { x: cx(i), y: H - 8, "text-anchor": "middle", class: "ax" }, cur.kind === "month" ? new Date(b.from + "T12:00:00").toLocaleDateString("en-US", { month: "short" }) : shortDay(b.from)));
    if (b.ad > 0) { const y1 = y(b.ad), h = Math.max(2, y(0) - y1), x = cx(i) - bw / 2, r = Math.min(4, bw / 2, h);
      g.append(sv("path", { d: `M${x} ${y1 + h}V${y1 + r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + r}V${y1 + h}Z`, fill: "#6250d6", class: "bar", style: `animation-delay:${Math.min(600, i * 16)}ms` })); }
  });
  const pts = cur.list.map((b, i) => [cx(i), y(b.spend)]);
  if (pts.length > 1) g.append(sv("polyline", { points: pts.map(p => p.join(",")).join(" "), pathLength: 1, class: "spend", fill: "none", stroke: "#0D1B14", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  if (pts.length <= 14) pts.forEach(p => g.append(sv("circle", { cx: p[0], cy: p[1], r: 3.5, fill: "#0D1B14", stroke: "#fff", "stroke-width": 2, class: "dot" })));
  cur.list.forEach((b, i) => g.append(sv("rect", { x: L + band * i, y: T, width: band, height: ih, fill: "transparent", class: "hit", tabindex: 0,
    "aria-label": `${bucketName(b, cur.kind)}: ${money(b.ad)} from ads, ads cost ${money(b.spend)}`,
    ...hover(() => [bucketName(b, cur.kind), ["#6250d6", "Sales from ads", money(b.ad)], ["", "What the ads cost", money(b.spend)], ["", "Orders from ads", String(b.adN)], ["", "Ad clicks · calls", `${b.clicks} · ${b.calls}`]]) })));
  return g;
}
// How sure a source is, from the sentence that came with it: picked by hand / confirmed by a record / a best guess /
// not known. Never made up: no sentence = not known.
function sureOf(a) {
  const n = a.note || "";
  if (a.fixed) return ["manual", "Picked by hand"];
  if (/best guess|Google credits/i.test(n)) return ["guess", "Best guess"];
  if (/Google confirmed|Google found no ad call|^Shopify: |^Came in through|^Rung up at the counter/.test(n)) return ["sure", "Confirmed"];
  return ["none", "Not known"];
}
const sureTag = a => { const k = sureOf(a); return el("span", { class: "cf " + k[0], title: a.fixed ? "Picked by hand in the order" : a.note || "Nothing recorded says how this buyer found the shop" }, k[1]); };
// Columns over time, one or more series stacked: series = [[value key, count key, colour, name], …]
function stackCols(width, b, series, label, H = 190) {
  const W = Math.max(260, Math.round(width)), L = 46, Rt = 8, T = 10, B = 24, iw = W - L - Rt, ih = H - T - B, n = b.list.length, sum = x => sumOf(series, q => x[q[0]]);
  const top = niceTop(Math.max(1, ...b.list.map(sum))), y = v => T + ih - ih * v / top, band = iw / n, bw = Math.max(2, Math.min(24, band - (band > 8 ? 4 : 1))), cx = i => L + band * i + band / 2;
  const g = sv("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": label });
  for (let i = 0; i <= 2; i++) { const v = top * i / 2;
    g.append(sv("line", { x1: L, x2: W - Rt, y1: y(v), y2: y(v), stroke: i ? "#E7ECE9" : "#C9D2CD", "stroke-width": 1 }), sv("text", { x: L - 6, y: y(v) + 3.5, "text-anchor": "end", class: "ax" }, axisMoney(v))); }
  const every = Math.max(1, Math.ceil(n / (W < 520 ? 5 : 10)));
  b.list.forEach((k, i) => {
    if (i % every === 0 || (n > 1 && i === n - 1 && (n - 1) % every > every / 2)) g.append(sv("text", { x: cx(i), y: H - 7, "text-anchor": "middle", class: "ax" }, b.kind === "month" ? new Date(k.from + "T12:00:00").toLocaleDateString("en-US", { month: "short" }) : shortDay(k.from)));
    let base = 0; const live = series.filter(q => k[q[0]] > 0);
    live.forEach((q, j) => { const v = k[q[0]], y1 = y(base + v), h = Math.max(2, y(base) - y1 - (j ? 2 : 0)), x = cx(i) - bw / 2, r = j === live.length - 1 ? Math.min(4, bw / 2, h) : 0;
      g.append(sv("path", { d: `M${x} ${y1 + h}V${y1 + r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + r}V${y1 + h}Z`, fill: q[2], class: "bar", style: `animation-delay:${Math.min(600, i * 16)}ms` })); base += v; });
  });
  b.list.forEach((k, i) => g.append(sv("rect", { x: L + band * i, y: T, width: band, height: ih, fill: "transparent", class: "hit", tabindex: 0,
    "aria-label": `${bucketName(k, b.kind)}: ` + series.map(q => `${q[3]} ${money(k[q[0]])}, ${k[q[1]]} orders`).join("; "),
    ...hover(() => [bucketName(k, b.kind), ...series.map(q => [q[2], q[3], `${money(k[q[0]])} · ${k[q[1]]} order${k[q[1]] === 1 ? "" : "s"}`])]) })));
  return g;
}
// One source opened from "Where the sales came from": its sales over the dates, and the orders behind it.
function srcOpen(w) {
  const r = AD.data; if (!r) return;
  const [from, to] = reportRange(), meta = CAME[w] || CAME.other, b = buckets(from, to), colour = (SRC_GROUP.find(g => g[0] === meta[2]) || [])[2] || "#0A7A4B";
  for (const x of r.days) if (x.came === w) { const k = b.list[b.at[x.d]]; if (k) { k.total += Number(x.total); k.n += x.n; } }
  const n = sumOf(b.list, k => k.n), total = sumOf(b.list, k => k.total), list = el("div", { class: "center" }, "Getting the orders…");
  const st = (l, v) => el("div", { class: "stat" }, el("span", {}, l), el("b", {}, v));
  const m = modal(meta[1], el("p", { class: "sub", style: "margin:0" }, spanText(from, to) + " · counted on the day each order was placed"),
    el("div", { class: "srcst" }, st("Orders", n.toLocaleString("en-US")), st("Sales", money(total)), st("Share of all sales", pct(total, Number(r.total) || 0)), st("Average order", n ? money(total / n) : "—")),
    el("h3", {}, `Sales by ${b.kind}`), stackCols(Math.min(680, innerWidth - 72), b, [["total", "n", colour, meta[1]]], `Sales from ${meta[1]} over time`, 160),
    el("h3", {}, "The orders"), list, el("div", { class: "acts" }, B("Close", () => m.remove(), "q")));
  m.classList.add("wide");
  call("dash_ads_source", { p_from: from, p_to: to, p_came: w }).then(d => { if (!m.isConnected) return;
    const sure = {}; for (const a of d.orders) { const k = sureOf(a); (sure[k[1]] = sure[k[1]] || { n: 0, c: k[0] }).n++; }
    list.className = ""; list.replaceChildren(
      d.orders.length ? el("div", { class: "tags cfsum" }, Object.entries(sure).map(([l, v]) => el("span", { class: "cf " + v.c }, `${l}: ${v.n}`))) : "",
      d.orders.length ? el("div", { class: "sros" }, d.orders.map(a => el("button", { class: "sro", type: "button", onclick: () => { m.remove(); openOrder(a.id); } },
        el("span", { class: "sro-d" }, fmtDate(a.d)), el("span", { class: "sro-n" }, el("b", {}, a.for || a.buyer || "No name"), el("small", {}, [ordNo(a.order), CH[a.channel], a.arrangement].filter(Boolean).join(" · "))),
        sureTag(a), el("b", { class: "sro-t" }, money(a.total))))) : el("div", { class: "empty" }, "No order in these dates."),
      d.n > d.orders.length ? el("small", { class: "sub" }, `Showing the newest ${d.orders.length} of ${d.n}.`) : "");
  }).catch(e => { list.className = "empty"; list.textContent = "The list of orders could not be read (" + e.message + "). The figures above are still right."; });
}
function feeBox() {
  const fees = (AD.data && AD.data.fees || []).map(f => ({ ...f, to: f.to || "" }));
  const name = el("input", { class: "in", value: "Sprout Media", maxlength: 40 }), amt = el("input", { class: "in", type: "number", inputmode: "decimal", min: 0, step: "0.01", placeholder: "For example 700" }),
    from = el("input", { class: "in", type: "date", value: home.today.slice(0, 8) + "01" }), to = el("input", { class: "in", type: "date" });
  const save = async next => { try { await call("dash_ads_fees", { p_fees: next }); m.remove(); toast("Saved"); views.ads.load(); } catch (e) { toast(e.message, true); } };
  const m = modal("Agency fee", el("p", { class: "sub", style: "margin:0" }, "What you pay an agency each month to run the ads, on top of what Google itself charges. A month's fee is spread evenly over that month's days."),
    fees.length ? fees.map((f, i) => el("div", { class: "row" }, el("span", { class: "grow" }, `${f.name}: ${money(f.monthly)} a month, from ${longDay(f.from, true)}${f.to ? " to " + longDay(f.to, true) : ""}`), B("Remove", () => save(fees.filter((_, j) => j !== i)), "s q")))
      : el("small", { class: "sub" }, "No fee typed in yet."),
    el("label", { class: "f" }, "Who", name), el("label", { class: "f" }, "Fee per month ($)", amt), el("label", { class: "f" }, "From", from), el("label", { class: "f" }, "Until (leave empty while it is still running)", to),
    el("div", { class: "acts" }, B("Add this fee", () => { const v = Number(amt.value); if (!(v > 0)) return amt.focus(); if (!from.value) return from.focus();
      save([...fees, { name: name.value.trim() || "Agency fee", monthly: v, from: from.value, to: to.value || "" }]); }, "p"), B("Close", () => m.remove(), "q")));
}
views.ads = { title: "Ads", owner: true, mount(box) {
  this.ctl = el("div", { class: "row rctl" }); this.out = el("div", { class: "view ads", style: "padding:0" });
  box.append(el("div", { class: "headline" }, el("h1", {}, "Ads"), B("Agency fee", feeBox, "s q")), this.ctl, this.out); this.load();
}, async load() {
  AD.data = AD.prev = null; this.update(); const [from, to] = reportRange(), c = compareRange(from, to);
  try { [AD.data, AD.prev] = await Promise.all([call("dash_ads", { p_from: from, p_to: to }), c ? call("dash_ads", { p_from: c[0], p_to: c[1] }) : null]); AD.fresh = true; }
  catch (e) { toast(e.message, true); }
  this.update();
}, update() {
  if (!this.out) return;
  if (AD.dirty) { AD.dirty = false; return this.load(); }      // a source was corrected in an order: add it up again
  const [from, to] = reportRange(), cr = compareRange(from, to), re = () => { AD.fresh = false; this.load(); };
  const day = k => el("input", { class: "in", type: "date", value: k === "from" ? from : to, max: home.today, "aria-label": k === "from" ? "From" : "To", onchange: e => { R[k] = e.target.value; if (k === "from" && !R.to) R.to = to; if (k === "to" && !R.from) R.from = from; re(); } });
  this.ctl.replaceChildren(select(R_OPTS, R.range, v => { if (v === "custom" && R.range !== "custom") { R.from = from; R.to = to; } R.range = v; re(); }, "Period"),
    R.range === "custom" && [day("from"), el("span", { class: "sub" }, "to"), day("to")],
    select(R_CMP, R.cmp, v => { R.cmp = v; re(); }, "Compare with"),
    R.range !== "custom" && el("span", { class: "sub" }, spanText(from, to)));
  const r = AD.data, p = AD.prev; if (!r) return this.out.replaceChildren(el("div", { class: "center" }, "Adding it up…"));
  const what = R.cmp === "year" ? "last year" : "the period before", t = adsTotals(r), o = p && adsTotals(p);
  // "spent" two ways: all-in (Google + the agency's fee) or Google's charges alone. No fee typed in = only the second exists.
  const hasFee = t.fee > 0, basis = hasFee ? AD.basis : "google", cost = x => basis === "google" ? x.google : x.spent, cur = adsFill(r, from, to, basis !== "google");
  const setBasis = v => { AD.basis = v; this.update(); }, backOn = (x, c) => c > 0 ? x.sales / c : null;
  const oa = o && cr && cr[0] >= AD_CALLS_FROM ? o : null;      // ad sales can only be compared with dates the phone match covers
  const back = x => backOn(x, cost(x)), per = x => x.n ? cost(x) / x.n : null, calm = d => { if (d) d.className = "delta"; return d; };      // more spend is not "good" or "bad": no colour
  const num = (v, fmt) => countUp(el("b", {}), v, fmt), whole = v => Math.round(v).toLocaleString("en-US");
  const kpi = (b, label, d, sub) => el("div", { class: "stat kpi" }, el("span", {}, label), b, sub && el("small", { class: "delta" }, sub), d);
  const beat = (() => { try { return JSON.parse(r.beat).at; } catch (e) { return null; } })(), stale = !beat || new Date(home.now) - new Date(beat) > 45 * 6e4;
  // where every sale came from: one row per source, in the fixed group order, biggest first inside a group
  const bySrc = {}; for (const x of r.days) { const k = bySrc[x.came] = bySrc[x.came] || { n: 0, total: 0 }; k.n += x.n; k.total += Number(x.total); }
  const grp = g => Object.entries(bySrc).filter(([w]) => (CAME[w] || CAME.other)[2] === g).sort((a, b) => b[1].total - a[1].total), gsum = g => sumOf(grp(g), x => x[1].total);
  const rows = SRC_GROUP.flatMap(([g, , c]) => grp(g).map(([w, v]) => [[srcBadge(w), " ", (CAME[w] || CAME.other)[1]], v.total, money(v.total), `${v.n} order${v.n === 1 ? "" : "s"} · ${pct(v.total, t.all)} of all sales`, c, () => srcOpen(w)]));
  // found through an AI answer (ChatGPT, Perplexity, Copilot, Claude): free answers and, apart, a paid AI ad
  const aiB = buckets(from, to); for (const k of aiB.list) Object.assign(k, { ai: 0, aiN: 0, aip: 0, aipN: 0 });
  for (const x of r.days) { const k = aiB.list[aiB.at[x.d]]; if (!k) continue; if (x.came === "ai") { k.ai += Number(x.total); k.aiN += x.n; } else if (x.came === "ai_ads") { k.aip += Number(x.total); k.aipN += x.n; } }
  const aiOf = d => { const xs = d.days.filter(x => x.came === "ai" || x.came === "ai_ads"); return { n: sumOf(xs, x => x.n), total: sumOf(xs, x => x.total), paid: sumOf(xs.filter(x => x.came === "ai_ads"), x => x.n) }; };
  const ai = aiOf(r), aiP = p && aiOf(p);
  const w = Math.max(280, (this.out.getBoundingClientRect().width || 700) - 30), unit = cur.kind === "day" ? "day" : cur.kind;
  const ads = r.ad_orders || [], why = a => a.fixed ? "Picked by hand in the order" : a.note || CAME[a.came][1];
  const sure = {}; for (const a of ads) { const k = sureOf(a), v = sure[k[1]] = sure[k[1]] || { n: 0, t: 0, c: k[0] }; v.n++; v.t += Number(a.total); }
  const adList = PHONE.matches ? el("div", { class: "olist" }, ads.map(a => prow("", () => openOrder(a.id), a.for || a.buyer || "No name", money(a.total), [fmtDate(a.d), CH[a.channel], ordNo(a.order)].filter(Boolean).join(" · "), "", sureOf(a)[1] + ": " + why(a))))
    : el("div", { class: "wrap" }, el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, ["Placed", "Order", "For", "How sure", "What ties it to an ad", "Total"].map((h, i) => el("th", { class: i === 5 ? "num" : "" }, h)))),
        el("tbody", {}, ads.map(a => el("tr", { tabindex: 0, onclick: () => openOrder(a.id) }, el("td", {}, fmtDate(a.d)), el("td", {}, el("div", { class: "tags" }, el("span", { class: "tag " + a.channel }, CH[a.channel] || a.channel), srcBadge(a.came)), el("small", {}, ordNo(a.order))),
          el("td", {}, a.for || a.buyer || "—", el("small", {}, a.arrangement || "")), el("td", {}, sureTag(a)), el("td", {}, why(a)), el("td", { class: "num" }, money(a.total)))))));
  this.out.classList.toggle("anim", AD.fresh);
  this.out.replaceChildren(
    !r.fees.length && el("div", { class: "card note row" }, el("span", { class: "grow" }, "The agency's monthly fee is not typed in yet, so “spent” below is only what Google charged."), B("Add the fee", feeBox, "s p")),
    stale && el("div", { class: "card note" }, beat ? `The ad figures were last read ${fmtStamp(beat)}. They refresh every 15 minutes while the shop PC is on.` : "The ad figures have not been read yet. They load within 15 minutes while the shop PC is on."),
    from < AD_CALLS_FROM && el("div", { class: "card note" }, `Phone orders before ${longDay(AD_CALLS_FROM, true)} cannot be matched to ad calls (the call records start that day), so “sales from ads” before then is too low. Website orders are complete.`),
    hasFee && el("div", { class: "seg2 adbasis", role: "group", "aria-label": "What counts as spent" },
      [["all", "All-in: Google + agency fee"], ["google", "Ad spend only"]].map(([k, l]) => el("button", { type: "button", "aria-pressed": String(basis === k), onclick: () => setBasis(k) }, l))),
    el("div", { class: "adtop" },
      el("div", { class: "adhero" }, el("span", {}, "Back for every $1 spent on ads", el("em", {}, hasFee ? (basis === "google" ? " · Google's charges only" : " · all-in") : "")), back(t) == null ? el("b", {}, "—") : num(back(t), v => "$" + v.toFixed(2)),
        el("p", {}, cost(t) > 0 ? [`${money(cost(t))} spent brought `, el("strong", {}, money(t.sales)), ` in sales from ${t.n} order${t.n === 1 ? "" : "s"} we can tie to an ad.`] : "Nothing was spent on ads in these dates."),
        hasFee && el("small", { class: "adalt" }, basis === "google" ? (backOn(t, t.spent) == null ? "" : `All-in, with the ${money(t.fee)} agency fee: $${backOn(t, t.spent).toFixed(2)} back for every $1.`)
          : (backOn(t, t.google) == null ? "" : `On Google's charges alone (${money(t.google)}): $${backOn(t, t.google).toFixed(2)} back for every $1.`)),
        oa && back(oa) != null && back(t) != null && delta(back(t), back(oa), what)),
      el("div", { class: "stats" },
        kpi(num(cost(t), money), basis === "google" && hasFee ? "Google ad spend" : "Spent on ads", o && calm(delta(cost(t), cost(o), what)), basis === "google" && hasFee ? `the ${money(t.fee)} agency fee is not counted here` : `Google ${money(t.google)}${t.fee ? " + fee " + money(t.fee) : ""}`),
        kpi(num(t.sales, money), "Sales from ads", oa && delta(t.sales, oa.sales, what), pct(t.sales, t.all) + " of all sales"),
        kpi(num(t.n, whole), "Orders from ads", oa && delta(t.n, oa.n, what), `${r.orders.toLocaleString("en-US")} orders in all`),
        kpi(per(t) == null ? el("b", {}, "—") : num(per(t), money), "Ad cost per order", oa && per(oa) != null && per(t) != null && calm(delta(per(t), per(oa), what)), "what one ad order cost"))),
    el("div", { class: "card chart" }, el("h2", {}, `Sales from ads and what the ads cost, by ${unit}`),
      adsChart(w, cur),
      el("div", { class: "lgd" }, el("span", {}, el("i", { style: "background:#6250d6" }), "Sales tied to an ad"), el("span", {}, el("i", { class: "ln", style: "background:#0D1B14" }), "What the ads cost (Google" + (t.fee && basis !== "google" ? " + agency fee" : "") + ")")),
      el("small", { class: "sub" }, `Counted on the day each order was placed. Cancelled orders are left out.${r.first_spend && r.first_spend > from ? ` Google's charges are loaded from ${longDay(r.first_spend, true)} on.` : ""}`)),
    el("div", { class: "card chart aicard" }, el("h2", {}, `Orders from ChatGPT and other AI answers, by ${unit}`),
      el("p", { class: "sub ailine" }, ai.n ? [el("b", {}, `${ai.n} order${ai.n === 1 ? "" : "s"} · ${money(ai.total)}`), ` · ${pct(ai.total, t.all)} of all sales `, aiP && delta(ai.total, aiP.total, what)] : "No order in these dates came from an AI answer."),
      ai.n ? stackCols(w, aiB, [["ai", "aiN", "#1baf7a", "Free AI answer"], ["aip", "aipN", "#6250d6", "Paid AI ad"]].filter(q => q[0] === "ai" || ai.paid), "Sales from AI answers over time") : "",
      ai.paid ? el("div", { class: "lgd" }, el("span", {}, el("i", { style: "background:#1baf7a" }), "Free AI answer"), el("span", {}, el("i", { style: "background:#6250d6" }), "Paid AI ad")) : "",
      el("small", { class: "sub" }, "Website orders whose buyer arrived from ChatGPT, Perplexity, Copilot or Claude, as the website recorded the visit. Someone who asked an AI and then typed the address counts as “came straight to the website”, so this is the least it can be.")),
    el("div", { class: "grid2" },
      el("div", { class: "card" }, el("h2", {}, "Where the sales came from"), el("small", { class: "sub" }, "Tap a source to see its orders."),
        el("div", { class: "split" }, el("div", { class: "sbar" }, t.all ? SRC_GROUP.filter(([g]) => gsum(g) > 0).map(([g, , c]) => el("i", { style: `flex:${gsum(g)};background:${c}` })) : el("i", { style: "flex:1;background:#E7ECE9" })),
          el("div", { class: "lgd" }, SRC_GROUP.map(([g, l, c]) => el("span", {}, el("i", { style: "background:" + c }), `${l} ${money(gsum(g))} (${pct(gsum(g), t.all)})`)))),
        rows.length ? hbars(rows) : el("div", { class: "empty" }, "No orders in these dates.")),
      el("div", {}, el("div", { class: "card" }, el("h2", {}, "What Google reports"),
          el("div", { class: "kv" }, [["Website purchases Google credits to the ads", `${whole(t.gp)} · ${money(t.gpv)}`], ["Calls from the ads", whole(t.calls)], ["Calls and taps on the Maps listing after an ad", whole(t.eng)], ["Direction requests after an ad", whole(t.dir)],
            ["Clicks on the ads", whole(t.clicks)], ["Times the ads were shown", whole(t.impr)], ["Google's charge per click", t.clicks ? money(t.google / t.clicks) : "—"],
            ["Google charged", money(t.google)], ["Agency fee for these dates", t.fee ? money(t.fee) : "not typed in"]].map(([l, v]) => [el("span", {}, l), el("b", {}, v)]))),
        el("div", { class: "card", style: "margin-top:14px" }, el("h2", {}, "How to read this"),
          el("p", { class: "sub", style: "margin:0 0 6px" }, "Website orders: tied to an ad when Shopify saw an ad click, or when Google credits the purchase to the ads. Google counts a buyer who clicked or watched an ad in the weeks before, even if they came back through a plain search, so its count is the generous one. Its purchases are pinned to orders by day and amount (shown before delivery and tax in Google's own figure)."),
          el("p", { class: "sub", style: "margin:0 0 6px" }, "Phone orders: Google only tells us an ad caller's area code and time. An ad call from the same area code within 2 hours before the order counts as an ad order; where Google has checked the caller's number, that answer is used instead."),
          el("p", { class: "sub", style: "margin:0 0 6px" }, "A call made from the Maps listing after an ad cannot be tied to an order: Google only says how many there were."),
          el("p", { class: "sub", style: "margin:0" }, "Walk-ins and anything the match gets wrong: open the order and set “How did they find us?”. Your pick always wins.")))),
    el("div", { class: "card" }, el("h2", {}, `Orders tied to an ad · ${ads.length}`),
      ads.length ? el("div", { class: "tags cfsum" }, Object.entries(sure).map(([l, v]) => el("span", { class: "cf " + v.c }, `${l}: ${v.n} · ${money(v.t)}`))) : "", ads.length ? adList : el("div", { class: "empty" }, "No order in these dates could be tied to an ad.")));
  if (AD.fresh) { AD.fresh = false; const out = this.out; setTimeout(() => out.classList.remove("anim"), 1600); }
} };

// ------------------------------------------------------------------------------------------ Team + devices (owner)
// One in-page question with a clear yes and a way back (before anything that books, removes or signs out).
function ask(text, yes) {
  return new Promise(ok => { const m = modal("Please confirm", el("p", { style: "white-space:pre-line;margin:0" }, text),
    el("div", { class: "acts" }, B(yes, () => { ok(true); m.remove(); }, "p"), B("No, go back", () => m.remove(), "q")));
    m.onclose = () => ok(false); });       // closed with Escape or a tap outside = no
}
function modal(title, ...kids) {
  const back = document.activeElement, inner = el("div", { tabindex: -1 }, el("h2", {}, title), kids);
  const m = el("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": title, onclick: e => e.target === m && m.remove() }, inner), gone = m.remove.bind(m);
  m.remove = () => { if (!m.isConnected) return; gone(); m.onclose && m.onclose(); if (back && back.isConnected) back.focus({ preventScroll: true }); };      // focus goes back to where it was
  document.body.append(m); inner.focus({ preventScroll: true }); return m;
}
function qrCanvas(text) {
  const q = qrcode(0, "M"); q.addData(text); q.make();
  const n = q.getModuleCount(), c = el("canvas", { class: "qr", width: n + 8, height: n + 8, role: "img", "aria-label": "QR code of the link" }), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, n + 8, n + 8); g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(x + 4, y + 4, 1, 1);
  return c;
}
// The QR drawing code (56 KB) is only needed here, so it is fetched the first time a link is shown, not on every start.
let qrLib;
const loadQr = () => qrLib = qrLib || new Promise((ok, bad) => { const s = el("script", { src: "vendor/qrcode.js" }); s.onload = ok; s.onerror = () => { qrLib = null; bad(); }; document.head.append(s); });
async function showLink(name, role, secret) {
  try { await loadQr(); } catch (e) { /* no code then: the link can still be copied */ }
  const links = [role !== "driver" && ["Dashboard", PUBLIC.dash + "#k=" + secret], role !== "florist" && ["Driver page (phone)", PUBLIC.driver + "#k=" + secret]].filter(Boolean);
  modal(`${name}'s personal link`, el("p", { class: "sub" }, "This is shown once. Let them scan the code with their phone camera, or send them the link privately. The first device they open it on is approved by itself (within 14 days); any other device will wait for your OK here."),
    links.map(([label, url]) => [el("b", {}, label), window.qrcode ? qrCanvas(url) : el("small", { class: "sub" }, "The code could not be drawn. Use Copy link instead."), el("div", { class: "acts" }, B("Copy link", () => copyText(url, "Link"), "s")) ]),
    el("div", { class: "acts" }, B("Done", e => e.target.closest(".modal").remove(), "p")));
}
async function teamDo(action, arg, ok) {
  try { team = await call("dash_team_do", { p_action: action, p_arg: arg }); await refresh(); ok && ok(); show(); } catch (e) { toast(e.message, true); }
}
async function showCode(p) {
  let r; try { r = await call("dash_team_code", { p_id: p.id }); } catch (e) { return toast(e.message, true); }
  modal(`Access code for ${r.name}`, el("div", { class: "bigcode", "aria-label": "Access code " + r.code.split("").join(" ") }, r.code),
    el("p", { style: "margin:0" }, `Good for ${r.minutes} minutes, and it works once.`),
    el("p", { class: "sub", style: "margin:0" }, r.role === "driver" ? "On their phone: open blooming-treasure.github.io/deliveries and type this code." : "On their phone: open the Blooming Treasure Orders app (or blooming-treasure.github.io/orders) and type this code.",
      " That phone then stays signed in until you remove it here."),
    el("div", { class: "acts" }, B("Copy the code", () => copyText(r.code, "Code"), "s"), B("Done", e => e.target.closest(".modal").remove(), "p")));
}
function addPerson() {
  const name = el("input", { class: "in", placeholder: "First name", maxlength: 40 }), role = el("select", { class: "in" }, [["driver", "Driver: the driver page on their phone"], ["florist", "Staff: the dashboard, no team or reports"], ["owner", "Owner: everything"]].map(([v, t]) => el("option", { value: v }, t)));
  const m = modal("Add a person", el("label", { class: "f" }, "Name", name), el("label", { class: "f" }, "What they can use", role),
    el("div", { class: "acts" }, B("Add and make a code", async () => { const n = name.value.trim(); if (!n) return name.focus();
      // the person gets a link key nobody ever sees (the database wants one); they sign in with the access code
      await teamDo("add", { name: n, role: role.value, key_hash: await sha256hex(randomSecret(32)) }, () => { m.remove(); const p = (team || []).filter(x => x.name === n).pop(); p && showCode(p); }); }, "p"), B("Cancel", () => m.remove(), "q")));
  name.focus();
}
views.team = { title: "Team", owner: true, mount(box) {
  this.out = el("div", { class: "grid2" });
  box.append(el("div", { class: "row" }, el("h1", { class: "grow", style: "font-family:var(--display);font-weight:500;font-size:1.55rem;color:var(--green)" }, "Team and devices"), B("Add a person", addPerson, "p")),
    el("p", { class: "sub" }, "Each person signs in once on their phone with an access code you make here. Remove a device or switch a person off and it stops working at once."), this.out);
  call("dash_team").then(t => { team = t; this.update(); }).catch(e => toast(e.message, true));
  call("dash_alerts").then(a => { this.alerts = a; this.update(); }).catch(() => {});
}, alertCard() {
  // Text alerts to MY OWN phone, from the shop's text number. Each owner sets his own; nothing here texts a customer.
  const a = this.alerts;
  if (!a) return null;
  const kinds = [["wire_answer", "The wire service writes about an order"], ["new_wire", "A new wire order comes in"], ["new_web", "A new website order comes in"],
    ["failed", "A delivery could not be made"], ["burq_cancel", "Burq's courier cancels"], ["driver_msg", "A driver writes to the shop about an order"],
    ["risk", "A timed delivery is still in the shop 15 minutes before it must leave"]];
  const set = async (k, on) => { try { this.alerts = await call("dash_alerts", { p_set: { ...a.alerts, [k]: on } }); toast(on ? "Alert on" : "Alert off"); } catch (e) { toast(e.message, true); } this.update(); };
  return el("div", { class: "card" }, el("b", { style: "font-size:1.05rem" }, "Text alerts to my phone"),
    el("small", { class: "sub" }, a.phone ? `Sent to your mobile ending ${a.ends}, from the shop's text number, 7am to 9pm. About a cent each.` : "There is no mobile number on file for you, so alerts cannot be sent. Ask Claude to add it."),
    kinds.map(([k, label_]) => el("label", { class: "tick", style: "display:flex;gap:8px;align-items:center;padding:5px 0" },
      el("input", { type: "checkbox", checked: !!a.alerts[k], disabled: !a.phone, onchange: e => set(k, e.target.checked) }), label_)));
}, update() {
  if (!team) return this.out.replaceChildren(el("div", { class: "center" }, "Loading…"));
  const roleName = { owner: "Owner", florist: "Staff", driver: "Driver" };
  this.out.replaceChildren(...[this.alertCard()].filter(Boolean), ...team.map(p => el("div", { class: "card" + (p.active ? "" : " off") },
    el("div", { class: "row" }, el("b", { class: "grow", style: "font-size:1.05rem" }, p.name), el("span", { class: "tag" + (p.role === "owner" ? " w" : "") }, roleName[p.role]), !p.active && el("span", { class: "tag b" }, "Switched off")),
    el("small", { class: "sub" }, "Last active " + ago(p.last_seen) + (p.today ? ` · ${p.today} deliveries today` : "") + (p.pos ? ` · last seen on the road ${ago(p.pos.at)}` : "")),
    p.devices.length ? p.devices.map(d => el("div", { class: "row dev", style: "border-top:1px solid var(--line);padding-top:7px" },
      el("span", { class: "grow" }, d.label || "Device", el("small", { class: "sub", style: "display:block" }, `added ${fmtDate(d.created_at)} · used ${ago(d.last_seen)}` + (d.ip ? ` · ${d.ip}` : ""))),
      el("span", { class: "tag " + (d.status === "approved" ? "" : d.status === "pending" ? "w" : "b") }, d.status === "pending" ? "Waiting" : d.status),
      d.status !== "approved" && B("Approve", () => teamDo("device", { id: d.id, status: "approved" }), "s p"), d.status !== "blocked" && B("Block", () => teamDo("device", { id: d.id, status: "blocked" }), "s d"),
      B("Remove", async () => await ask("Remove this device? It will have to ask again.", "Remove") && teamDo("device", { id: d.id, status: "remove" }), "s q"))) : el("div", { class: "sub" }, "No device has opened this link yet."),
    p.active && el("div", { class: "acts", style: "margin-top:8px" }, B(p.id === home.me.id ? "Access code for another device of mine" : "Access code", () => showCode(p), "s p", { title: "A code to sign in on a phone: 15 minutes, works once." })),
    p.id !== home.me.id && el("div", { class: "acts", style: "margin-top:8px" },
      B(p.active ? "Switch off" : "Switch on", async () => (!p.active || await ask(`Switch ${p.name} off? Their link stops working at once.`, "Switch off")) && teamDo("active", { id: p.id, active: !p.active }), "s " + (p.active ? "d" : "")),
      B("New link", async () => { if (!await ask(`Make a new link for ${p.name}? The old link and all their devices stop working.`, "Make a new link")) return; const s = randomSecret(24);
        await teamDo("relink", { id: p.id, key_hash: await sha256hex(s) }, () => showLink(p.name, p.role, s)); }, "s q")))));
} };

// ------------------------------------------------------------------------------------------ Activity (owner)
const A = { staff: "", action: "", views: false, rows: [] };
async function loadActivity(more) {
  try { const r = await call("dash_activity", { p_q: { staff: A.staff, action: A.action, views: A.views, limit: 100, offset: more ? A.rows.length : 0 } }); A.rows = more ? A.rows.concat(r) : r; A.more = r.length === 100; } catch (e) { toast(e.message, true); }
  if (route.view === "activity") views.activity.update();
}
views.activity = { title: "Activity", owner: true, mount(box) {
  this.ctl = el("div", { class: "row" }); this.out = el("div");
  box.append(el("h1", {}, "Activity log"), el("p", { class: "sub" }, "Every sign-in, tap, upload and change, with who did it, on which device and from which internet address. Nothing here can be edited or deleted."), this.ctl, this.out);
  (team ? Promise.resolve(team) : call("dash_team")).then(t => { team = t; this.controls(); }); loadActivity();
}, controls() {
  this.ctl.replaceChildren(select([["", "Everyone"], ...(team || []).map(p => [p.id, p.name])], A.staff, v => { A.staff = v; loadActivity(); }, "Person"),
    select([["", "Everything"], ["order.", "Order changes"], ["driver.", "Driver actions"], ["media.", "Photos and videos"], ["team.", "Team changes"], ["device.", "Sign-ins and devices"], ["burq.", "Burq"], ["orders.", "Searches and exports"]], A.action, v => { A.action = v; loadActivity(); }, "Kind"),
    el("label", { class: "row check" }, el("input", { type: "checkbox", checked: A.views, onchange: e => { A.views = e.target.checked; loadActivity(); } }), "Also show who opened which order or customer"));
}, update() {
  const more = a => [a.detail.q && `“${a.detail.q}”`, a.detail.text, a.detail.label, a.detail.kind, a.detail.name, a.detail.status, a.detail.fee && money(a.detail.fee), a.detail.error].filter(Boolean).join(" · ");
  this.out.replaceChildren(!A.rows.length ? el("div", { class: "card empty" }, "Nothing yet.") : PHONE.matches ? el("div", { class: "olist" }, A.rows.map(a => prow("arow", a.order_id && (() => openOrder(a.order_id)), ACT[a.action] || a.action, "",
      [a.actor, ordNo(a.order)].filter(Boolean).join(" · ") || "—", fmtStamp(a.at), [...new Set([more(a), a.device, a.ip].filter(Boolean))].join(" · ")))) :
    el("div", { class: "wrap" }, el("table", { class: "tbl" }, el("thead", {}, el("tr", {}, ["When", "Who", "What", "Order", "Device"].map(h => el("th", {}, h)))),
    el("tbody", {}, A.rows.map(a => el("tr", { style: a.order_id ? "" : "cursor:default", tabindex: a.order_id ? 0 : null, onclick: () => a.order_id && openOrder(a.order_id) }, el("td", {}, fmtStamp(a.at)), el("td", {}, a.actor || "—"),
      el("td", {}, ACT[a.action] || a.action, el("small", {}, more(a))),
      el("td", {}, ordNo(a.order) || ""), el("td", {}, a.device || "", el("small", {}, a.ip || ""))))))),
    A.more && el("div", { class: "row", style: "margin-top:10px" }, B("Show more", () => loadActivity(true), "q")));
} };

// ------------------------------------------------------------------------------------------ system status
// Refresh button (owner 2026-11-29: changes were not showing until the app was closed and reopened). A plain reload can
// serve the copy the phone or the website host has kept for some minutes, so the button first fetches every file of
// the page again past that kept copy, and only then reloads. A red dot on the button means the published version is
// newer than the one running (looked at every 5 minutes and whenever the app comes back to the front).
const appFiles = () => [location.pathname, ...[...document.querySelectorAll("script[src],link[rel=stylesheet][href]")].map(e => e.src || e.href).filter(u => u.startsWith(location.origin))];
async function refreshApp() {
  const typing = route.view === "neworder" && N.f && !N.cur && (N.f.first_name.trim() || N.f.items.some(i => i.name.trim()));
  if (typing && !await ask("Refresh now?\n\nThe order you are typing has not been saved and will be cleared.", "Refresh")) return;
  if (sending.length) { toast("A photo is still being sent. Try again in a moment."); return; }
  const b = document.getElementById("refresh");
  if (b) { b.disabled = true; b.classList.add("spin"); }
  try { await Promise.all(appFiles().map(u => fetch(u, { cache: "reload" }))); } catch (e) { /* offline: a plain reload is all that can be done */ }
  location.reload();
}
const APPV = { mine: null, t: 0, told: false };
async function appVersion(how) {       // a short fingerprint of dash.js: the kept copy ("force-cache") or the published one ("no-store")
  const r = await fetch(new URL("dash.js", location.href), { method: how === "no-store" ? "HEAD" : "GET", cache: how });
  return r.ok ? r.headers.get("etag") || r.headers.get("last-modified") || "" : "";
}
async function appCheck() {
  try {
    if (APPV.mine == null) APPV.mine = await appVersion("force-cache");
    const now = await appVersion("no-store"), b = document.getElementById("refresh");
    if (!b || !now || !APPV.mine || now === APPV.mine) return;
    b.classList.add("new"); b.title = "A newer version is ready. Tap to refresh.";
    if (!APPV.told) { APPV.told = true; toast("A newer version of the app is ready.", false, ["Refresh", refreshApp]); }
  } catch (e) { /* offline, or the host hides these headers: the button still works */ }
}
function appWatch() {
  if (APPV.t) return;
  APPV.t = setInterval(appCheck, 300000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) appCheck(); });
  setTimeout(appCheck, 4000);
}

const WIRE_HOW = "On the shop PC, press \u201cSigned out of Hana\u201d at the top of Bloom Desk, then \u201cSign in to Hana now\u201d, and type the Hana user name and password in the window that opens.";
// Shop PC only: the local server opens the sign-in window (loop/hana_wire.py --signin) and brings it to the front. The
// user name and password are typed in THAT window: they never pass through this page.
async function hanaSignIn(e) {
  try {
    const j = await (await fetch("/api/hana-signin", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
    if (!j.ok) throw new Error(j.why || "the sign-in window could not be opened");
    const m = e && e.target.closest(".modal"); if (m) m.remove();
    toast(j.already ? "The Hana sign-in window is already open on this PC: it is in front now." : "A Hana sign-in window opened on this PC. Type your user name and password there, then answer Y to let this PC sign in by itself from now on.");
  } catch (err) { toast("Could not open the sign-in window: " + err.message + ". Double-click \u201cHana sign-in\u201d on this PC\u2019s desktop instead.", true); }
}
function hanaSignBox() {
  modal("Signed out of Hana", el("p", {}, "The shop PC keeps its own sign-in to Hana for wire orders. Hana has ended it, so until someone signs in again:"),
    el("p", { class: "sub" }, "\u2022 messages from the wire services (answers, price changes, cancellations) do not show in Bloom Desk"),
    el("p", { class: "sub" }, "\u2022 Request $$$, Answer, Ask and Reject cannot be sent from Bloom Desk: send them in Hana itself"),
    el("p", { class: "sub" }, "\u2022 finished deliveries are not marked Delivered in Hana, so the wire service gets no delivery confirmation from here"),
    ON_SHOP_PC ? el("p", {}, el("b", {}, "To fix it: "), "press the button below. A small window opens on this PC: type your Hana user name and password there. Answer Y when it asks to keep them, and this PC signs in by itself from then on. The red line goes away within a minute or two.")
      : el("p", {}, el("b", {}, "To fix it: "), "this has to be done at the shop PC. Open Bloom Desk there, press \u201cSigned out of Hana\u201d at the top, then \u201cSign in to Hana now\u201d."),
    el("p", { class: "sub" }, "New orders, cancellations and everything else still arrive as usual: that feed does not need the sign-in."),
    el("div", { class: "acts" }, ON_SHOP_PC && B("Sign in to Hana now", hanaSignIn, "p"), B("Close", e => e.target.closest(".modal").remove(), ON_SHOP_PC ? "q" : "p")));
}
function systemBox() {
  const h = health(), b = home.beats, line = (name, k, extra) => el("div", { class: "row" }, el("span", { class: "grow" }, name), el("span", { class: "sub" }, b[k] ? ago(b[k].at) + (extra || "") : "never"));
  modal("System status", el("p", { class: "sub" }, "The shop PC feeds this dashboard. If it is off or offline, new orders stop arriving here until it is back."),
    line("Orders from the website and Hana (checked every minute)", "orders", b.orders ? ` · ${b.orders.info.web} web, ${b.orders.info.hana} Hana in view` : ""),
    line("Hana export (every 3 minutes, 7am to 9pm)", "hana", b.hana && b.hana.info.ok === false ? " · FAILED" : ""),
    line("Wire messages through Hana (every minute)", "wire", b.wire && b.wire.ok === false ? " \u00b7 SIGNED OUT of Hana" : ""),
    line("Burq couriers (every minute, 7am to 9pm)", "burq", b.burq && b.burq.info.mode ? ` · booking mode: ${b.burq.info.mode}` : ""),
    line("Video compression and the OneDrive copy", "media", b.media && b.media.info.waiting ? ` · ${b.media.info.waiting} waiting` : ""),
    el("div", { class: "row" }, el("span", { class: "grow" }, "Customer messages"), el("span", { class: "sub" }, home.mode === "live" ? "LIVE" : "record-only (nothing is sent)")),
    el("div", { class: "row" }, el("span", { class: "grow" }, "Photos and videos stored online"), el("span", { class: "sub" }, (home.storage / 1048576).toFixed(1) + " MB of 1,000 MB")),
    el("div", { class: "row" }, el("span", { class: "grow" }, "This device"), el("span", { class: "sub" }, deviceLabel())),
    el("div", { class: "acts" }, B("Close", e => e.target.closest(".modal").remove(), "p")));
}
noteHash(); swipeBack(goBack);
start();
