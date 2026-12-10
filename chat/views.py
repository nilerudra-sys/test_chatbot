import json
import logging
import os

import anthropic
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_POST

from . import assistant
from .tools import HANDOFF, save_lead

logger = logging.getLogger(__name__)

MAX_USER_CHARS = 1500
MAX_BODY_BYTES = 400_000


def index(request):
    return render(request, "chat/index.html")


def _fallback(reason):
    return JsonResponse({
        "reply": assistant.FALLBACK_TEXT,
        "chips": [],
        "cards": [{"type": "fallback", "faq": assistant.FALLBACK_FAQ, **HANDOFF}],
        "fallback": True,
        "reason": reason,
    })


def _parse(request):
    if len(request.body) > MAX_BODY_BYTES:
        return None
    try:
        return json.loads(request.body or b"{}")
    except (ValueError, UnicodeDecodeError):
        return None


@require_POST
def chat_api(request):
    data = _parse(request)
    if data is None:
        return JsonResponse({"error": "Invalid request"}, status=400)
    text = str(data.get("message", "")).strip()[:MAX_USER_CHARS]
    if not text:
        return JsonResponse({"error": "Empty message"}, status=400)
    history = data.get("history") if isinstance(data.get("history"), list) else []
    context = data.get("context") if isinstance(data.get("context"), dict) else {}
    if context.get("lead_submitted"):
        text += "\n\n(Note from the website: this visitor has already submitted the demo request form.)"

    if not os.environ.get("ANTHROPIC_API_KEY"):
        return _fallback("not_configured")
    try:
        result = assistant.respond(history, text)
    except anthropic.BadRequestError:
        # Usually a malformed or stale history; retry once from a clean slate.
        logger.warning("Bad request, retrying without history", exc_info=True)
        try:
            result = assistant.respond([], text)
        except anthropic.APIError:
            logger.exception("Claude API error after retry")
            return _fallback("api_error")
    except anthropic.APIError:
        # Covers rate limits, timeouts, connection and server errors.
        logger.exception("Claude API error")
        return _fallback("api_error")
    except Exception:  # noqa: BLE001
        logger.exception("Unexpected chat error")
        return _fallback("error")
    if not result["reply"] and not result["cards"]:
        result["reply"] = "Sorry, I lost my train of thought. Could you say that again?"
    return JsonResponse({**result, "fallback": False})


@require_POST
def lead_api(request):
    data = _parse(request)
    if data is None:
        return JsonResponse({"error": "Invalid request"}, status=400)
    form = data.get("form") or {}
    if not str(form.get("name", "")).strip() or not str(form.get("contact", "")).strip():
        return JsonResponse({"error": "Please add your name and a phone number or email."}, status=400)
    lead = save_lead(form, data.get("brief") or {})
    return JsonResponse({"ok": True, "lead": lead})
