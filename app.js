import { SUPABASE_URL, SUPABASE_KEY, EMAIL_FUNCTION, emailPayload } from "./config.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
const $ = s => document.querySelector(s), app = $("#app");
const configured = !SUPABASE_KEY.startsWith("PASTE");
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const zar = n => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(n);
const when = d => new Date(d).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "full", timeStyle: "short" });
const toast = m => { const t = $("#toast"); t.textContent = m; t.style.display = "block"; setTimeout(() => t.style.display = "none", 4500); };
const STATUS = { verified: ["Verified by MASTER BOOK", "ok"], listed_unverified: ["Credentials not yet verified", "warn"], pending: ["Pending review", "warn"], suspended: ["Suspended", "warn"] };
let user = null, role = "investor";
async function loadUser() {
  if (!sb) return;
  user = (await sb.auth.getSession()).data.session?.user ?? null; role = "investor";
  if (user) { const { data } = await sb.from("mb_profiles").select("role").eq("id", user.id).maybeSingle(); role = data?.role || "investor"; }
  $("#auth").innerHTML = user ? `<a href="#/dash">Dashboard</a><a href="#" id="out">Log out</a>` : `<a href="#/login">Log in</a><a class="btn" href="#/register">Register</a>`;
  $("#out") && ($("#out").onclick = async e => { e.preventDefault(); await sb.auth.signOut(); location.hash = "#/"; });
}
$("#burger").onclick = () => $("#menu").classList.toggle("open");
const needSetup = () => `<div class="wrap"><div class="card"><h2>One-time setup needed</h2><p>Open <code>js/config.js</code> and paste your Supabase publishable key, then commit the file.</p></div></div>`;
const page = (t, body) => `<div class="wrap"><h1>${t}</h1>${body}</div>`;
const card = a => `<div class="card"><h3>${esc(a.display_name)}</h3><span class="tag ${STATUS[a.verification_status][1]}">${STATUS[a.verification_status][0]}</span><p>${esc((a.bio || "").slice(0, 110))}</p><p><span class="tag">${esc(a.expertise)}</span> <span class="tag">${esc(a.location || "Online")}</span></p><p><b>${zar(a.price_zar)}</b> · ${a.duration_min} min</p><a class="btn dark" href="#/adviser/${a.id}">View &amp; book</a></div>`;
const routes = {
  async "/"() {
    let feat = ""; if (sb) { const { data } = await sb.from("mb_advisers").select("*").in("verification_status", ["listed_unverified", "verified"]).limit(3); feat = (data || []).map(card).join("") || `<p>Advisers will appear here once approved.</p>`; }
    return `<div class="hero"><h1>Know where to invest. Speak to someone who can help.</h1><p>MASTER BOOK connects investors with investment advisers. Compare experience and fees, then book a consultation in minutes.</p><a class="btn" href="#/advisers">Find an adviser</a> <a class="btn alt" href="#/register">Create account</a></div>
<section><h2>Featured advisers</h2><div class="grid">${feat}</div></section>
<section><h2>Why MASTER BOOK</h2><div class="grid"><div class="card"><h3>Transparent</h3><p>Clear consultation fees in rand.</p></div><div class="card"><h3>Honest verification</h3><p>Every adviser shows their real verification status.</p></div><div class="card"><h3>Secure</h3><p>Accounts protected by row-level security.</p></div></div></section>
<section><h2>FAQ</h2><div class="card"><b>Do you guarantee returns?</b><p>No. MASTER BOOK does not guarantee returns or give personalised advice.</p><b>Are advisers FSCA-authorised?</b><p>Only those marked Verified have been checked. Always confirm an FSP number on the FSCA website.</p></div></section>`;
  },
  async "/advisers"() {
    if (!sb) return needSetup();
    const { data } = await sb.from("mb_advisers").select("*").in("verification_status", ["listed_unverified", "verified"]); const all = data || [];
    window.__f = () => { const q = $("#q").value.toLowerCase(), mx = +$("#mx").value || 1e9, s = $("#s").value;
      let r = all.filter(a => (a.display_name + a.expertise + a.location + a.bio).toLowerCase().includes(q) && a.price_zar <= mx);
      r.sort((a, b) => s == "p" ? a.price_zar - b.price_zar : a.display_name.localeCompare(b.display_name));
      $("#res").innerHTML = r.map(card).join("") || `<p>No advisers match your search.</p>`; };
    setTimeout(window.__f);
    return page("Discover advisers", `<div class="row"><input id="q" placeholder="Search name, expertise, location" oninput="__f()"><input id="mx" type="number" placeholder="Max price (R)" oninput="__f()"><select id="s" onchange="__f()"><option value="n">Sort: name</option><option value="p">Sort: price</option></select></div><div class="grid" id="res"></div>`);
  },
  async "/adviser/:id"(id) {
    if (!sb) return needSetup();
    const { data: a } = await sb.from("mb_advisers").select("*").eq("id", id).maybeSingle(); if (!a) return page("Not found", "<p>Adviser not available.</p>");
    window.__slots = async () => { const d = $("#day").value; if (!d) return; const { data, error } = await sb.rpc("mb_free_slots", { p_adviser: id, p_day: d });
      $("#sl").innerHTML = error ? esc(error.message) : (data || []).map(x => `<button onclick="__book('${x.slot}')">${new Date(x.slot).toLocaleTimeString("en-ZA", { timeZone: "Africa/Johannesburg", timeStyle: "short" })}</button>`).join("") || "No free times that day."; };
    window.__book = async t => { if (!user) { toast("Please log in to book."); location.hash = "#/login"; return; }
      if (!confirm(`Book ${when(t)} for ${zar(a.price_zar)}?`)) return;
      const { data, error } = await sb.rpc("mb_book", { p_adviser: id, p_start: t }); if (error) return toast(error.message);
      notify("booked", data); toast("Booked! Times are South African Standard Time."); location.hash = "#/dash"; };
    return page(esc(a.display_name), `<span class="tag ${STATUS[a.verification_status][1]}">${STATUS[a.verification_status][0]}</span><div class="card"><p>${esc(a.bio)}</p><p><b>Expertise:</b> ${esc(a.expertise)} · <b>Type:</b> ${esc(a.consult_type)} · <b>FSP no:</b> ${esc(a.fsp_number || "not supplied")}</p><p><b>${zar(a.price_zar)}</b> for ${a.duration_min} min</p></div><h3>Choose a date (SAST)</h3><input type="date" id="day" min="${new Date().toISOString().slice(0, 10)}" onchange="__slots()"><div class="slots" id="sl"></div>`);
  },
  async "/how"() { return page("How it works", `<div class="grid"><div class="card"><h3>Investors</h3><p>1. Browse advisers. 2. Register. 3. Pick a time. 4. Attend your consultation.</p></div><div class="card"><h3>Advisers</h3><p>1. Register. 2. Apply from your dashboard. 3. Get reviewed. 4. Receive bookings.</p></div></div>`); },
  async "/about"() { return page("About", `<p>MASTER BOOK helps people with money to invest meet professionals who can explain their options. We do not give financial advice or guarantee returns.</p>`); },
  async "/contact"() { window.__c = e => { e.preventDefault(); const f = new FormData(e.target); location.href = `mailto:?subject=${encodeURIComponent("MASTER BOOK enquiry from " + f.get("n"))}&body=${encodeURIComponent(f.get("m"))}`; }; return page("Contact", `<form class="card" onsubmit="__c(event)"><input name="n" required placeholder="Your name"><input type="email" required placeholder="Email"><textarea name="m" required rows="5" placeholder="Message"></textarea><button class="btn">Send</button><p><small>This opens your email app. Edit it in index/app.js once you have a support address.</small></p></form>`); },
  async "/login"() { if (!sb) return needSetup(); window.__l = async e => { e.preventDefault(); const f = new FormData(e.target); const { error } = await sb.auth.signInWithPassword({ email: f.get("e"), password: f.get("p") }); if (error) return toast(error.message); await loadUser(); location.hash = "#/dash"; };
    window.__r = async () => { const e = $("[name=e]").value; if (!e) return toast("Enter your email first."); const { error } = await sb.auth.resetPasswordForEmail(e, { redirectTo: location.origin + location.pathname }); toast(error ? error.message : "Reset link sent if the account exists."); };
    return page("Log in", `<form class="card" onsubmit="__l(event)"><input name="e" type="email" required placeholder="Email"><input name="p" type="password" required placeholder="Password"><button class="btn">Log in</button> <a href="#" onclick="__r();return false">Forgot password?</a></form>`); },
  async "/register"() { if (!sb) return needSetup(); window.__g = async e => { e.preventDefault(); const f = new FormData(e.target); if (f.get("p").length < 8) return toast("Password needs 8+ characters.");
      const { error } = await sb.auth.signUp({ email: f.get("e"), password: f.get("p"), options: { data: { full_name: f.get("n") }, emailRedirectTo: location.origin + location.pathname } }); toast(error ? error.message : "Check your email to confirm your account."); };
    return page("Create account", `<form class="card" onsubmit="__g(event)"><input name="n" required placeholder="Full name"><input name="e" type="email" required placeholder="Email"><input name="p" type="password" required minlength="8" placeholder="Password (8+ characters)"><button class="btn">Register</button></form>`); },
  async "/dash"() {
    if (!user) { location.hash = "#/login"; return ""; }
    const { data: ap } = await sb.from("mb_appointments").select("*,mb_advisers(display_name)").order("starts_at"); const rows = ap || [];
    window.__x = async id => { const a = rows.find(r => r.id == id); if (new Date(a.starts_at) - Date.now() < 864e5 && !confirm("Within 24 hours of the start: late cancellation may be subject to the adviser's policy. Cancel anyway?")) return; if (!confirm("Cancel this appointment?")) return;
      const { error } = await sb.from("mb_appointments").update({ status: "cancelled" }).eq("id", id); if (error) return toast(error.message); notify("cancelled", id); route(); };
    const t = rows.map(r => `<tr><td>${when(r.starts_at)}</td><td>${esc(r.mb_advisers?.display_name)}</td><td>${r.status}</td><td>${r.status == "confirmed" && new Date(r.starts_at) > new Date() ? `<button class="btn" onclick="__x('${r.id}')">Cancel</button>` : ""}</td></tr>`).join("");
    let extra = ""; const { data: mine } = await sb.from("mb_advisers").select("*").eq("user_id", user.id).maybeSingle();
    if (mine) extra = `<div class="card"><h3>Your adviser profile</h3><span class="tag ${STATUS[mine.verification_status][1]}">${STATUS[mine.verification_status][0]}</span></div>`;
    else { window.__a = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target));
        const { data, error } = await sb.from("mb_advisers").insert({ user_id: user.id, display_name: f.dn, bio: f.bio, expertise: f.ex, location: f.loc, fsp_number: f.fsp, price_zar: +f.pr, duration_min: +f.du }).select().single(); if (error) return toast(error.message);
        await sb.from("mb_availability").insert([1, 2, 3, 4, 5].map(w => ({ adviser_id: data.id, weekday: w, start_time: f.st, end_time: f.en }))); toast("Application submitted for review."); route(); };
      extra = `<form class="card" onsubmit="__a(event)"><h3>Apply as an adviser</h3><input name="dn" required placeholder="Display name"><textarea name="bio" required placeholder="Biography"></textarea><input name="ex" required placeholder="Expertise e.g. Retirement, Unit trusts"><input name="loc" placeholder="Location"><input name="fsp" placeholder="FSP licence number (will be checked)"><div class="row"><input name="pr" type="number" min="0" required placeholder="Price (R)"><input name="du" type="number" min="15" max="240" value="60"><input name="st" type="time" value="09:00"><input name="en" type="time" value="17:00"></div><button class="btn">Submit application</button></form>`; }
    if (role == "admin") { const { data: all } = await sb.from("mb_advisers").select("*"); window.__v = async (id, s) => { const { error } = await sb.from("mb_advisers").update({ verification_status: s }).eq("id", id); toast(error ? error.message : "Updated"); };
      extra += `<div class="card"><h3>Admin: advisers</h3><table>${(all || []).map(a => `<tr><td>${esc(a.display_name)}<br><small>FSP: ${esc(a.fsp_number || "-")}</small></td><td><select onchange="__v('${a.id}',this.value)">${Object.keys(STATUS).map(s => `<option ${s == a.verification_status ? "selected" : ""}>${s}</option>`).join("")}</select></td></tr>`).join("")}</table></div>`; }
    return page("Dashboard", `<div class="card"><h3>Appointments (SAST)</h3><table>${t || "<tr><td>No appointments yet.</td></tr>"}</table></div>${extra}`);
  }
};
async function notify(type, id) { try { const { error } = await sb.functions.invoke(EMAIL_FUNCTION, { body: emailPayload(type, id) }); if (error) toast("Saved, but the email could not be sent (check config.js)."); } catch { toast("Saved, but the email could not be sent."); } }
async function route() {
  const h = location.hash.slice(1) || "/"; $("#menu").classList.remove("open"); app.innerHTML = `<div class="wrap">Loading…</div>`;
  try { const m = h.match(/^\/adviser\/(.+)$/); app.innerHTML = await (m ? routes["/adviser/:id"](m[1]) : (routes[h] || (async () => page("Page not found", `<a href="#/">Home</a>`)))()); } catch (e) { app.innerHTML = page("Something went wrong", esc(e.message)); }
  window.scrollTo(0, 0);
}
addEventListener("hashchange", route);
if (sb) sb.auth.onAuthStateChange(() => loadUser());
loadUser().then(route);
