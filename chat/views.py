import json
import logging

from google.genai import errors as genai_errors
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

    if not assistant.has_api_key():
        return _fallback("not_configured")
    try:
        result = assistant.respond(history, text)
    except genai_errors.ClientError as e:
        if getattr(e, "code", None) != 400:
            # 401/403 bad key, 429 free-tier rate limit, etc.
            logger.exception("Gemini client error")
            return _fallback("api_error")
        # 400 is usually a malformed or stale history; retry once from a clean slate.
        logger.warning("Bad request, retrying without history", exc_info=True)
        try:
            result = assistant.respond([], text)
        except genai_errors.APIError:
            logger.exception("Gemini API error after retry")
            return _fallback("api_error")
    except genai_errors.APIError:
        # Server errors and other API failures.
        logger.exception("Gemini API error")
        return _fallback("api_error")
    except Exception:  # noqa: BLE001
        logger.exception("Unexpected chat error")
        return _fallback("error")
    if not result["reply"] and not result["cards"]:
        result["reply"] = "Sorry, I lost my train of thought. Could you say that again?"
    return JsonResponse({**result, "fallback": False})


def health(request):
    """Diagnostics: is the key set, and does a tiny model call work? Never returns the key."""
    info = {"api_key_set": assistant.has_api_key(), "models": assistant.MODELS}
    if not info["api_key_set"]:
        info["ok"] = False
        info["error"] = "GEMINI_API_KEY is not set for this deployment. Add it in Vercel, then redeploy."
        return JsonResponse(info)
    try:
        r = assistant.respond([], "Reply with the single word: ok")
        info.update(ok=True, model_used=assistant.current_model(), sample_reply=r["reply"][:80])
    except genai_errors.APIError as e:
        info.update(ok=False, model_tried=assistant.current_model(),
                    error_code=getattr(e, "code", None), error=str(e)[:300])
    except Exception as e:  # noqa: BLE001
        info.update(ok=False, error=f"{type(e).__name__}: {str(e)[:300]}")
    return JsonResponse(info)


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
