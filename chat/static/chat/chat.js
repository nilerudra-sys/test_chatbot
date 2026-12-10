(() => {
  "use strict";
  const body = document.getElementById("chatBody");
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");
  const csrf = document.querySelector('meta[name="csrf-token"]').content;

  const HANDOFF = { phone: "+91 96500 68620", phone_href: "tel:+919650068620", contact_url: "https://khaata.in/contact" };
  const WELCOME = "Hi! I'm the Khaata assistant. I can check if Khaata fits your business, show what it would fix for you, and estimate what it could save. What brings you here today?";
  const WELCOME_CHIPS = ["I sell on Amazon / Flipkart", "I'm an accountant / CA", "How much does it cost?", "Just exploring"];

  let history = [];          // full model conversation history, returned by the server
  let lastBrief = {};        // latest lead brief from the assistant
  let leadSubmitted = false;
  let busy = false;

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function md(text) {
    // Minimal, safe formatting: escape first, then bold, bullets and links.
    let h = esc(text).trim();
    h = h.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    h = h.replace(/^\s*[-•]\s+/gm, "• ");
    h = h.replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    return h;
  }
  const fmt = (n) => Number(n).toLocaleString("en-IN");
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function scroll() { body.scrollTop = body.scrollHeight; }
  function clearChips() { body.querySelectorAll(".chips").forEach((c) => c.remove()); }

  function addMsg(role, text) {
    if (!text) return;
    const m = el("div", "msg " + role);
    if (role === "bot") m.innerHTML = md(text); else m.textContent = text;
    body.appendChild(m); scroll();
  }
  function addChips(chips) {
    clearChips();
    if (!chips || !chips.length) return;
    const wrap = el("div", "chips");
    chips.forEach((c) => {
      const b = el("button", "chip"); b.type = "button"; b.textContent = c;
      b.addEventListener("click", () => send(c));
      wrap.appendChild(b);
    });
    body.appendChild(wrap); scroll();
  }
  function typing(on) {
    const t = body.querySelector(".typing");
    if (on && !t) { body.appendChild(el("div", "typing", "<i></i><i></i><i></i>")); scroll(); }
    if (!on && t) t.remove();
  }

  // ---------- cards ----------
  const STATUS = { supported: "Supported", needs_confirmation: "Needs confirmation", not_listed: "Not listed" };
  const ICON = { supported: "✅", needs_confirmation: "⚠️", not_listed: "❔" };

  function card(c) {
    let node;
    if (c.type === "compatibility") {
      node = el("div", "card", "<h4>Compatibility check</h4>" + (c.items || []).map((i) =>
        `<div class="row"><span>${ICON[i.status] || ""}</span><div style="flex:1"><span class="nm">${esc(i.name)}</span> <span class="badge ${esc(i.status)}">${STATUS[i.status] || esc(i.status)}</span><div class="nt">${esc(i.note)}</div></div></div>`).join(""));
    } else if (c.type === "solution") {
      node = el("div", "card", "<h4>How Khaata would help you</h4>" +
        `<ol class="sol">${(c.items || []).map((i) => `<li><span class="p">${esc(i.problem)}</span><br>${esc(i.solution)}</li>`).join("")}</ol>` +
        ((c.workflow_steps || []).length ? `<div class="flow">${c.workflow_steps.map((s, k) => `<span>${k + 1}. ${esc(s)}</span>`).join("")}</div>` : "") +
        (c.suggested_plan ? `<div class="plan"><strong>Suggested plan:</strong> ${esc(c.suggested_plan)}</div>` : ""));
    } else if (c.type === "savings") {
      const extra = c.staff_cost_saved_inr !== undefined
        ? `<div class="stat" style="grid-column:1/-1"><b>₹${fmt(c.net_monthly_benefit_inr)}</b><span>net monthly benefit (₹${fmt(c.staff_cost_saved_inr)} staff time − Khaata cost)</span></div>` : "";
      node = el("div", "card", `<h4>Rough estimate for ${fmt(c.monthly_orders)} orders / month</h4>
        <div class="stats">
          <div class="stat"><b>~${fmt(c.hours_saved_per_month)} hrs</b><span>manual work saved a month (~${c.working_days_saved} working days)</span></div>
          <div class="stat"><b>~₹${fmt(c.estimated_monthly_cost_inr)}</b><span>a month on pay-as-you-go (₹${c.price_per_invoice_inr}/invoice)</span></div>
          ${extra}
        </div>
        <div class="basis">${esc(c.basis)} ${esc(c.free_tier_note)}</div>`);
    } else if (c.type === "demo_form") {
      lastBrief = c.brief || {};
      node = demoForm(lastBrief);
    } else if (c.type === "handoff") {
      node = handoffCard(c.reason);
    } else if (c.type === "fallback") {
      node = el("div", "card", "<h4>Quick answers</h4><div class=\"faq\">" + (c.faq || []).map((f) =>
        `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join("") + "</div>");
      body.appendChild(node);
      node = handoffCard("");
    }
    if (node) { body.appendChild(node); scroll(); }
  }

  function handoffCard(reason) {
    const n = el("div", "card", "<h4>Talk to the Khaata team</h4>" + (reason ? `<p style="margin:0 0 8px">${esc(reason)}</p>` : "") +
      `<div class="contact-opts">
        <a href="${HANDOFF.phone_href}">📞 Call ${HANDOFF.phone}</a>
        <a href="${HANDOFF.contact_url}" target="_blank" rel="noopener">✉️ Contact page</a>
        <button type="button" class="cb">🔁 Request a callback</button>
      </div>`);
    n.querySelector(".cb").addEventListener("click", () => { n.after(demoForm({ ...lastBrief, reason: "callback" })); scroll(); });
    return n;
  }

  function demoForm(brief) {
    const isCallback = brief.reason === "callback" || brief.reason === "handoff";
    const n = el("div", "card", `<h4>${isCallback ? "Request a callback" : "Book a free demo"}</h4>
      <form class="form" novalidate>
        <input name="name" placeholder="Your name" maxlength="100" required>
        <input name="contact" placeholder="Phone or email" maxlength="120" required>
        <input name="preferred_time" placeholder="Best time to reach you (optional)" maxlength="100">
        <div class="err" hidden></div>
        <button type="submit">${isCallback ? "Request callback" : "Request demo"}</button>
      </form>`);
    const f = n.querySelector("form");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(f).entries());
      const err = f.querySelector(".err");
      if (!data.name.trim() || !data.contact.trim()) { err.textContent = "Please add your name and a phone number or email."; err.hidden = false; return; }
      f.querySelector("button").disabled = true;
      try {
        const r = await fetch("/api/lead", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf }, body: JSON.stringify({ form: data, brief }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Something went wrong");
        leadSubmitted = true;
        n.replaceWith(leadSummary(j.lead));
        addMsg("bot", `Thanks, ${data.name.trim().split(" ")[0]}! The Khaata team will reach out soon. Anything else you'd like to know in the meantime?`);
        addChips(["What happens in the demo?", "How do I get started?", "No, that's all"]);
      } catch (ex) {
        err.textContent = ex.message + ". You can also call " + HANDOFF.phone + "."; err.hidden = false;
        f.querySelector("button").disabled = false;
      }
    });
    return n;
  }

  function leadSummary(lead) {
    const b = lead.brief || {};
    const li = [];
    const add = (k, v) => { if (v && (!Array.isArray(v) || v.length)) li.push(`<li><strong>${k}:</strong> ${esc(Array.isArray(v) ? v.join(", ") : v)}</li>`); };
    add("Channels", b.marketplaces); add("Monthly orders", b.monthly_orders); add("Accounting software", b.accounting_software);
    add("Bookkeeping", b.bookkeeper); add("Problems", b.pain_points); add("Compatibility", b.compatibility_notes);
    add("Estimate", b.estimate); add("Questions for the team", b.open_questions);
    return el("div", "card", `<h4>✅ Request sent · ${esc(lead.id)}</h4>
      <p style="margin:0 0 6px">${esc(lead.name)} · ${esc(lead.contact)}${lead.preferred_time ? " · " + esc(lead.preferred_time) : ""}</p>
      ${li.length ? `<p style="margin:6px 0 4px;color:var(--muted);font-size:12.5px">Summary shared with the team, so you won't need to repeat yourself:</p><ul class="brief">${li.join("")}</ul>` : ""}`);
  }

  // ---------- conversation ----------
  async function send(text) {
    text = String(text || "").trim();
    if (!text || busy) return;
    busy = true; sendBtn.disabled = true; clearChips();
    addMsg("user", text);
    input.value = "";
    typing(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        body: JSON.stringify({ message: text, history, context: { lead_submitted: leadSubmitted } }),
      });
      const j = await r.json();
      typing(false);
      if (!r.ok) throw new Error(j.error || "Request failed");
      if (!j.fallback && Array.isArray(j.history)) history = j.history;
      addMsg("bot", j.reply);
      (j.cards || []).forEach(card);
      addChips(j.chips);
    } catch (e) {
      typing(false);
      addMsg("bot", "Sorry, something went wrong on my side. You can try again, or reach the team directly.");
      card({ type: "handoff", reason: "" });
    } finally {
      busy = false; sendBtn.disabled = false;
      if (window.matchMedia("(min-width: 641px)").matches) input.focus();
    }
  }

  function reset() {
    history = []; lastBrief = {}; leadSubmitted = false;
    body.innerHTML = "";
    addMsg("bot", WELCOME);
    addChips(WELCOME_CHIPS);
  }

  form.addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
  document.getElementById("resetBtn").addEventListener("click", reset);
  document.getElementById("handoffBtn").addEventListener("click", () => { clearChips(); card({ type: "handoff", reason: "" }); });
  document.getElementById("launcher").addEventListener("click", () => document.body.classList.add("chat-open"));
  document.getElementById("closeBtn").addEventListener("click", () => document.body.classList.remove("chat-open"));
  document.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", () => {
    document.body.classList.add("chat-open");
    document.getElementById("chat").scrollIntoView({ behavior: "smooth", block: "center" });
    send(b.dataset.start);
  }));

  reset();
})();
