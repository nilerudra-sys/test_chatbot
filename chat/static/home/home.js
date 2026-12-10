(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const csrf = $('meta[name="csrf-token"]').content;

  // Open the assistant with a question (used by FAQ "no results").
  function ask(text) {
    document.body.classList.add("chat-open");
    const input = $("#chatInput");
    input.value = text;
    $("#chatForm").requestSubmit();
  }

  // ---------- 3. Marquee: duplicate the row for a seamless loop ----------
  const rows = $$(".k-marquee-row");
  if (rows.length === 2) rows[1].innerHTML = rows[0].innerHTML;

  // ---------- 11. Interactive workflow ----------
  const STEPS = [
    { t: "Connect your marketplace", p: "Authorise Khaata from your Amazon Seller Central (SP-API) or Flipkart account in a few clicks. No passwords shared.",
      v: [["Amazon Seller Central", "Connected"], ["Flipkart Seller Hub", "Connected"], ["Tally on your PC", "Connected"]] },
    { t: "Import with one click", p: "Pick a day, week, month or a single invoice. Khaata pulls sales, refunds and stock items at 70–100 invoices a minute.",
      v: [["Sales invoices", "1,742"], ["Refunds → credit notes", "100"], ["Stock items matched", "312"]] },
    { t: "Reconcile automatically", p: "Every import is checked against the marketplace's own reports, so missing invoices and GST mismatches show up before filing.",
      v: [["Invoices in marketplace report", "1,842"], ["Invoices in Khaata", "1,842"], ["GSTR-1 mismatches", "0"]] },
    { t: "Push to Tally, file GST", p: "Clean, GST-split vouchers land in Tally ERP 9 or TallyPrime. Your CA files from books that already match.",
      v: [["Vouchers created in Tally", "1,842"], ["CGST / SGST / IGST ledgers", "Mapped"], ["Ready for GSTR-1", "Yes"]] },
  ];
  const tabs = $$(".k-flow-tabs button");
  function showStep(i) {
    const s = STEPS[i];
    tabs.forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
    $("#stepTitle").textContent = s.t;
    $("#stepText").textContent = s.p;
    const v = $("#stepVisual");
    v.innerHTML = s.v.map(([a, b]) => `<div class="k-fv-row"><span>${esc(a)}</span><span class="k-fv-tag">${esc(b)}</span></div>`).join("");
    v.style.animation = "none"; void v.offsetWidth; v.style.animation = "";
  }
  let stepTimer = null, stepIdx = 0;
  tabs.forEach((b, i) => b.addEventListener("click", () => { clearInterval(stepTimer); stepIdx = i; showStep(i); }));
  showStep(0);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    stepTimer = setInterval(() => { stepIdx = (stepIdx + 1) % STEPS.length; showStep(stepIdx); }, 5000);
  }

  // ---------- 9. ROI calculator (same formula as the assistant's savings tool) ----------
  const TIERS = [[500, 2.5], [2000, 2.2], [5000, 2.0]];
  const pricePer = (n) => { for (const [cap, p] of TIERS) if (n * p <= cap) return p; return 2.0; };
  function estimate(orders) {
    const hours = Math.round(orders * 3 / 60);
    const price = pricePer(orders);
    return { hours, days: Math.round(hours / 8 * 10) / 10, price, cost: Math.round(orders * price) };
  }
  const range = $("#orders"), rate = $("#rate");
  function roi() {
    const n = +range.value, e = estimate(n), r = Math.max(0, +rate.value || 0);
    $("#ordersOut").textContent = n.toLocaleString("en-IN");
    $("#hoursOut").textContent = e.hours.toLocaleString("en-IN");
    $("#daysOut").textContent = e.days;
    $("#costOut").textContent = inr(e.cost);
    const net = e.hours * r - e.cost;
    $("#netOut").textContent = (net < 0 ? "−" : "") + inr(Math.abs(net));
  }
  range.addEventListener("input", roi); rate.addEventListener("input", roi); roi();

  // ---------- 12. Plan picker ----------
  const planIn = $("#planOrders");
  function pickPlan() {
    const n = Math.max(0, Math.floor(+planIn.value || 0));
    const basic = n <= 100;
    $("#planBasic").classList.toggle("k-pick", basic);
    $("#planAcc").classList.toggle("k-pick", !basic);
    const e = estimate(n);
    $("#planAnswer").innerHTML = basic
      ? `<b>Basic is enough to start.</b> Your first 100 invoices are free. Move to Accountant when you want them in Tally.`
      : `<b>Accountant plan</b>, about <b>${inr(e.cost)} a month</b> at ₹${e.price.toFixed(2)} per invoice, saving roughly <b>${e.hours.toLocaleString("en-IN")} hours</b> of manual entry.`;
  }
  planIn.addEventListener("input", pickPlan); pickPlan();

  // ---------- 6-8. FAQ: categories, working search, accordion ----------
  const FAQ = [
    ["start", "What is Khaata?", "Khaata imports your e-commerce sales, refunds and stock items into Tally at the click of a button, so you never type them in by hand. It's built for online sellers, business owners, in-house accountants and CAs."],
    ["start", "How do I connect my Amazon account?", "Sign up free, then authorise Khaata from the Accounting Apps section of the Amazon Seller App Store. Amazon now uses SP-API for this, so you don't need the old MWS token. Then add your seller details in Khaata's Settings."],
    ["start", "Can I import just one day, or one invoice?", "Yes. Import for a day, a week, a month, or even a single invoice."],
    ["start", "Do you offer a demo?", "Yes, a free personal demo. Pick a slot in the booking section below, or call +91 96500 68620."],
    ["int", "Which marketplaces do you support?", "Amazon and Flipkart are live. Shopify, Snapdeal, Swiggy and Zomato are listed too; the team confirms coverage for your account in the demo."],
    ["int", "Which version of Tally works?", "Tally ERP 9 is supported. TallyPrime support is being confirmed; ask the team in your demo."],
    ["int", "Do you work with QuickBooks?", "QuickBooks is listed as a partner. Talk to the team about your setup."],
    ["price", "How much does Khaata cost?", "Your first 100 invoices are free on Basic. The Accountant plan is pay-as-you-go at ₹2 to ₹2.50 per invoice, depending on how much you recharge."],
    ["price", "Do my points expire?", "No. Points never expire, and you can use them for analytics and re-pricing tools too."],
    ["data", "Are the entries GST-ready?", "Yes. Each entry carries CGST, SGST and IGST, GSTIN numbers for B2B clients, stock items, shipping and gift-wrap fees."],
    ["data", "How are refunds handled?", "Refunds are imported as credit notes, with stock quantities adjusted. Partial refunds can be customised with the team."],
    ["data", "How do I know nothing is missing?", "Khaata reconciles each import against the marketplace's own data, and shows missing invoices day by day."],
    ["data", "Is my data safe?", "Data transfer is fully encrypted using secure, standardised technology."],
    ["data", "Does Khaata file my GST return?", "No. Khaata gives you clean, reconciled books in Tally; you or your CA file the return. Sellers have used it to bring GSTR-1 mismatch errors from 113 to 0."],
  ];
  const list = $("#faqList"), search = $("#faqSearch");
  let cat = "all";
  const hl = (text, q) => {
    const t = esc(text);
    if (!q) return t;
    const re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    return t.replace(re, "<mark>$1</mark>");
  };
  function renderFaq() {
    const q = search.value.trim();
    const ql = q.toLowerCase();
    const words = ql.split(/\s+/).filter(Boolean);
    const items = FAQ.filter(([c, qq, a]) => (cat === "all" || c === cat) &&
      words.every((w) => (qq + " " + a).toLowerCase().includes(w)));
    list.innerHTML = items.map(([, qq, a], i) =>
      `<div class="k-q"><button type="button" aria-expanded="${q && i === 0 ? "true" : "false"}" aria-controls="faq-a-${i}" id="faq-q-${i}">${hl(qq, words.length === 1 ? q : "")}</button>` +
      `<div class="k-q-a" id="faq-a-${i}" role="region" aria-labelledby="faq-q-${i}" ${q && i === 0 ? "" : "hidden"}><p>${hl(a, words.length === 1 ? q : "")}</p></div></div>`).join("");
    $("#faqEmpty").hidden = items.length > 0;
    $("#faqTerm").textContent = q;
  }
  list.addEventListener("click", (e) => {
    const b = e.target.closest(".k-q button");
    if (!b) return;
    const open = b.getAttribute("aria-expanded") === "true";
    b.setAttribute("aria-expanded", String(!open));
    b.nextElementSibling.hidden = open;
  });
  search.addEventListener("input", renderFaq);
  $$(".k-faq-cats button").forEach((b) => b.addEventListener("click", () => {
    cat = b.dataset.cat;
    $$(".k-faq-cats button").forEach((x) => x.classList.toggle("on", x === b));
    renderFaq();
  }));
  $("#faqAsk").addEventListener("click", () => ask(search.value.trim() || "I have a question about Khaata"));
  renderFaq();

  // ---------- 10. Demo booking with day + time picker ----------
  const daysEl = $("#days"), slotsEl = $("#slots");
  const SLOTS = ["10:00 AM", "11:30 AM", "2:00 PM", "3:30 PM", "5:00 PM"];
  let day = null, slot = null;
  const d = new Date();
  const days = [];
  while (days.length < 5) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) days.push(new Date(d)); // Mon–Sat
  }
  daysEl.innerHTML = days.map((x, i) => `<button type="button" aria-pressed="false" data-i="${i}">${x.toLocaleDateString("en-IN", { weekday: "short" })}<small>${x.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></button>`).join("");
  slotsEl.innerHTML = SLOTS.map((s) => `<button type="button" aria-pressed="false">${s}</button>`).join("");
  function pick(container, btn) { $$("button", container).forEach((b) => b.setAttribute("aria-pressed", String(b === btn))); }
  daysEl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; day = days[+b.dataset.i]; pick(daysEl, b); });
  slotsEl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; slot = b.textContent; pick(slotsEl, b); });

  $("#bookForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, err = $("#bookErr");
    const data = Object.fromEntries(new FormData(f).entries());
    const problems = [];
    if (!day) problems.push("a day");
    if (!slot) problems.push("a time");
    if (!data.name.trim()) problems.push("your name");
    if (!data.contact.trim()) problems.push("a phone number or email");
    if (problems.length) { err.textContent = "Please choose " + problems.join(", ") + "."; err.hidden = false; return; }
    err.hidden = true;
    const when = day.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }) + ", " + slot + " IST";
    const btn = f.querySelector("button[type=submit]");
    btn.disabled = true; btn.textContent = "Sending…";
    try {
      const r = await fetch("/api/lead", {
        method: "POST", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        body: JSON.stringify({ form: { name: data.name, contact: data.contact, preferred_time: when },
          brief: { source: "homepage demo booking", monthly_orders: data.orders || "" } }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Something went wrong");
      f.hidden = true;
      const done = $("#bookDone");
      done.innerHTML = `<span class="k-pill k-pill-y">Request sent · ${esc(j.lead.id)}</span>
        <h3>See you ${esc(when)}.</h3>
        <p>Thanks, ${esc(data.name.trim().split(" ")[0])}. The Khaata team will confirm on <b>${esc(data.contact)}</b>.</p>
        <ul><li>Keep your Seller Central login handy</li><li>Have Tally open on the computer you use</li><li>Note any GST errors you've had</li></ul>
        <button class="k-btn k-btn-ghost" type="button" data-start="I just booked a demo. What should I prepare?">Questions before the demo? Ask the assistant</button>`;
      done.hidden = false;
      done.querySelector("[data-start]").addEventListener("click", (ev) => ask(ev.currentTarget.dataset.start));
    } catch (ex) {
      err.textContent = ex.message + ". You can also call +91 96500 68620."; err.hidden = false;
      btn.disabled = false; btn.textContent = "Request this slot";
    }
  });
})();
