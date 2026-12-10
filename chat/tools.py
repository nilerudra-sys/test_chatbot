"""Deterministic business tools the assistant can call.

Numbers and compatibility answers come from this code, never from the model,
so they are consistent and match Khaata's published figures.
"""
import json
import logging
import os
import re
import uuid
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

# --- Compatibility -----------------------------------------------------------

SUPPORTED = "supported"
CONFIRM = "needs_confirmation"
NOT_LISTED = "not_listed"

# key: canonical name, aliases, status, note
CATALOGUE = [
    ("Amazon", ["amazon", "amazon.in", "amazon seller", "amazon india"], SUPPORTED,
     "Core product: Amazon sales and refunds into Tally."),
    ("Flipkart", ["flipkart"], SUPPORTED,
     "Listed by Khaata; exact report coverage is confirmed in the demo."),
    ("Tally ERP 9", ["tally erp 9", "tally erp9", "erp 9", "erp9", "tally erp", "tally"], SUPPORTED,
     "Khaata's pages describe importing into Tally ERP 9."),
    ("TallyPrime", ["tallyprime", "tally prime"], CONFIRM,
     "Khaata's site mentions Tally ERP 9; the team will confirm TallyPrime support."),
    ("Shopify", ["shopify"], CONFIRM, "Mentioned in Khaata's site description; details to confirm."),
    ("Snapdeal", ["snapdeal"], CONFIRM, "Named in Khaata's FAQ; details to confirm."),
    ("Swiggy", ["swiggy"], CONFIRM, "Logo shown on khaata.in; details to confirm."),
    ("Zomato", ["zomato"], CONFIRM, "Logo shown on khaata.in; details to confirm."),
    ("QuickBooks", ["quickbooks", "quick books", "intuit"], CONFIRM,
     "Logo shown on khaata.in; details to confirm."),
]


def _match(name: str):
    n = re.sub(r"\s+", " ", name.strip().lower())
    # Prefer the longest alias match so "tally prime" beats "tally".
    best = None
    for canonical, aliases, status, note in CATALOGUE:
        for a in aliases + [canonical.lower()]:
            if n == a or re.search(r"\b" + re.escape(a) + r"\b", n):
                if best is None or len(a) > best[0]:
                    best = (len(a), canonical, status, note)
    if best:
        return {"name": best[1], "status": best[2], "note": best[3]}
    return {"name": name.strip()[:60], "status": NOT_LISTED,
            "note": "Not in Khaata's published integrations. The team may still be able to help."}


def check_compatibility(marketplaces=None, accounting_software=None):
    items = []
    for m in (marketplaces or [])[:10]:
        if str(m).strip():
            items.append({"type": "Sales channel", **_match(str(m))})
    for a in (accounting_software or [])[:5]:
        if str(a).strip():
            items.append({"type": "Accounting software", **_match(str(a))})
    any_issue = any(i["status"] != SUPPORTED for i in items)
    return {
        "items": items,
        "summary": ("Some items need confirmation from the Khaata team." if any_issue
                    else "Everything listed is supported according to khaata.in."),
    }


# --- Savings estimate -----------------------------------------------------------

MINUTES_PER_ORDER = 3.0  # Khaata: ~100 hours saved per 2,000 orders/month
PRICE_TIERS = [  # (max recharge in Rs, price per invoice)
    (500, 2.5),
    (2000, 2.2),
    (5000, 2.0),
]


def _per_invoice_price(monthly_invoices: int) -> float:
    # Choose the tier a seller would land in when recharging for one month.
    for cap, price in PRICE_TIERS:
        if monthly_invoices * price <= cap:
            return price
    return PRICE_TIERS[-1][1]


def estimate_savings(monthly_orders, staff_cost_per_hour=None):
    try:
        orders = int(float(monthly_orders))
    except (TypeError, ValueError):
        return {"error": "monthly_orders must be a number"}
    orders = max(0, min(orders, 500000))
    hours = round(orders * MINUTES_PER_ORDER / 60)
    price = _per_invoice_price(orders)
    cost = round(orders * price)
    cost_low = round(orders * 2.0)
    cost_high = round(orders * 2.5)
    result = {
        "monthly_orders": orders,
        "hours_saved_per_month": hours,
        "working_days_saved": round(hours / 8, 1),
        "estimated_monthly_cost_inr": cost,
        "cost_range_inr": [cost_low, cost_high],
        "price_per_invoice_inr": price,
        "free_tier_note": "The first 100 invoices are free on the Basic plan.",
        "basis": ("Rough estimate from Khaata's published figures: about 100 hours saved per "
                  "2,000 orders a month, and Rs 2 to Rs 2.50 per invoice on the pay-as-you-go "
                  "Accountant plan. Assumes one invoice per order."),
    }
    if staff_cost_per_hour:
        try:
            rate = float(staff_cost_per_hour)
            if rate > 0:
                labour = round(hours * rate)
                result["staff_cost_saved_inr"] = labour
                result["net_monthly_benefit_inr"] = labour - cost
        except (TypeError, ValueError):
            pass
    return result


# --- Leads -----------------------------------------------------------------

LEAD_LOG = os.environ.get("LEAD_LOG_PATH", "/tmp/khaata_leads.jsonl")


def save_lead(form: dict, brief: dict):
    lead = {
        "id": "L-" + uuid.uuid4().hex[:8].upper(),
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "name": str(form.get("name", ""))[:100],
        "contact": str(form.get("contact", ""))[:120],
        "preferred_time": str(form.get("preferred_time", ""))[:100],
        "brief": brief if isinstance(brief, dict) else {},
    }
    try:
        with open(LEAD_LOG, "a", encoding="utf-8") as f:
            f.write(json.dumps(lead, ensure_ascii=False) + "\n")
    except OSError:
        logger.warning("Could not write lead log")
    logger.info("New demo request %s", lead["id"])
    hook = os.environ.get("LEAD_WEBHOOK_URL")
    if hook:
        try:
            import requests
            requests.post(hook, json=lead, timeout=5)
        except Exception:  # noqa: BLE001 - a webhook failure must not break the chat
            logger.warning("Lead webhook failed")
    return lead


# --- Tool schemas for the model-----------------------------------------------------

TOOLS = [
    {
        "name": "check_compatibility",
        "description": (
            "Check the visitor's sales channels and accounting software against Khaata's "
            "published integrations. Call this as soon as you know at least one channel or "
            "accounting software. Returns supported / needs_confirmation / not_listed per item. "
            "The result is shown to the visitor as a card, so do not repeat every line."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "marketplaces": {"type": "array", "items": {"type": "string"},
                                 "description": "Sales channels, e.g. Amazon, Flipkart, Shopify, Swiggy"},
                "accounting_software": {"type": "array", "items": {"type": "string"},
                                        "description": "e.g. TallyPrime, Tally ERP 9, QuickBooks"},
            },
            "required": ["marketplaces", "accounting_software"],
        },
    },
    {
        "name": "estimate_savings",
        "description": (
            "Rough monthly hours saved and approximate cost with Khaata, from the visitor's "
            "monthly order volume, using Khaata's published figures. Call when the visitor gives "
            "an order volume and wants to know if it is worth it, or after a recommendation. "
            "Never calculate these numbers yourself. Shown as a card."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "monthly_orders": {"type": "integer", "description": "Orders per month across channels"},
                "staff_cost_per_hour": {"type": "number",
                                        "description": "Optional: what manual accounting costs them per hour, in INR"},
            },
            "required": ["monthly_orders"],
        },
    },
    {
        "name": "show_solution",
        "description": (
            "Show a personalised recommendation card: for each pain point the visitor described, "
            "the Khaata capability that addresses it (only capabilities in the knowledge base), "
            "plus a short workflow and the suggested plan. Use after discovery."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "items": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "problem": {"type": "string", "description": "The visitor's problem in their words, short"},
                            "solution": {"type": "string", "description": "How Khaata addresses it, one sentence"},
                        },
                        "required": ["problem", "solution"],
                    },
                },
                "workflow_steps": {"type": "array", "items": {"type": "string"},
                                   "description": "3 to 4 short steps of how they would use Khaata"},
                "suggested_plan": {"type": "string", "description": "Plan suggestion, one sentence"},
            },
            "required": ["items", "workflow_steps", "suggested_plan"],
        },
    },
    {
        "name": "show_demo_form",
        "description": (
            "Show the demo request form so the visitor can enter name, phone or email and a "
            "preferred time. Call when the visitor wants a demo, a callback or to talk to the team. "
            "Fill the brief with everything learned so far so the team does not ask again. "
            "Never ask for contact details in chat; the form collects them."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "marketplaces": {"type": "array", "items": {"type": "string"}},
                "monthly_orders": {"type": "string", "description": "Volume as stated, e.g. 'about 1,500'"},
                "accounting_software": {"type": "string"},
                "bookkeeper": {"type": "string", "description": "Who does the books, if known"},
                "pain_points": {"type": "array", "items": {"type": "string"}},
                "compatibility_notes": {"type": "string"},
                "estimate": {"type": "string", "description": "Savings estimate shown, if any"},
                "open_questions": {"type": "array", "items": {"type": "string"},
                                   "description": "Questions for the team to answer, e.g. unsupported integrations"},
                "reason": {"type": "string", "enum": ["demo", "callback", "handoff"]},
            },
            "required": ["pain_points", "reason"],
        },
    },
    {
        "name": "offer_human_handoff",
        "description": (
            "Show human contact options (phone, contact page, callback). Use when the visitor asks "
            "for a person, is an existing customer with an account issue, asks something outside "
            "the knowledge base, or seems frustrated."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"reason": {"type": "string", "description": "Short reason, shown to the visitor"}},
            "required": ["reason"],
        },
    },
]

HANDOFF = {
    "phone": "+91 96500 68620",
    "phone_href": "tel:+919650068620",
    "contact_url": "https://khaata.in/contact",
}


def run_tool(name: str, args: dict):
    """Run a tool. Returns (result_for_model, card_for_ui)."""
    args = args if isinstance(args, dict) else {}
    if name == "check_compatibility":
        r = check_compatibility(args.get("marketplaces"), args.get("accounting_software"))
        return r, {"type": "compatibility", **r}
    if name == "estimate_savings":
        r = estimate_savings(args.get("monthly_orders"), args.get("staff_cost_per_hour"))
        if "error" in r:
            return r, None
        return r, {"type": "savings", **r}
    if name == "show_solution":
        card = {
            "type": "solution",
            "items": [{"problem": str(i.get("problem", ""))[:160], "solution": str(i.get("solution", ""))[:300]}
                      for i in (args.get("items") or [])[:6] if isinstance(i, dict)],
            "workflow_steps": [str(s)[:160] for s in (args.get("workflow_steps") or [])[:5]],
            "suggested_plan": str(args.get("suggested_plan", ""))[:300],
        }
        return {"shown": True}, card
    if name == "show_demo_form":
        brief = {k: v for k, v in args.items() if v not in (None, "", [])}
        return ({"shown": True, "note": "Form displayed. Wait for the visitor to submit it."},
                {"type": "demo_form", "brief": brief})
    if name == "offer_human_handoff":
        reason = str(args.get("reason", ""))[:200]
        return {"shown": True, **HANDOFF}, {"type": "handoff", "reason": reason, **HANDOFF}
    return {"error": f"Unknown tool {name}"}, None
