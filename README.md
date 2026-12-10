# Khaata Assistant (chatbot MVP prototype)

An AI business and sales assistant for [khaata.in](https://khaata.in), built with Django and Claude.
It turns a website visit into a short conversation: understand → diagnose → recommend → convert.

## MVP features

| # | Feature | Where |
|---|---|---|
| F1 | Grounded product Q&A from a curated knowledge base | `chat/knowledge.md`, system prompt in `chat/assistant.py` |
| F2 | Guided needs discovery and pain-point diagnosis | system prompt |
| F3 | Integration compatibility checker (supported / needs confirmation / not listed) | `check_compatibility` in `chat/tools.py` |
| F4 | Personalised solution and workflow card | `show_solution` tool |
| F5 | Savings and cost snapshot from Khaata's published figures | `estimate_savings` in `chat/tools.py` |
| F6 | Demo request with auto lead summary | `show_demo_form` tool + `/api/lead` |
| F7 | Human handoff + fallback mode when the AI is unavailable | `offer_human_handoff`, `FALLBACK_FAQ` |

Numbers and compatibility answers come from plain Python functions, never from the model, so they are
consistent. Contact details are collected by a form and never pass through the model.

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # then put your ANTHROPIC_API_KEY in .env
python manage.py runserver
```

Open http://localhost:8000. Without an API key the chat still works in fallback mode (quick answers and contact options).

## Configuration (environment variables)

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key (required for AI replies) |
| `KHAATA_MODEL` | Claude model, default `claude-opus-5-5` (e.g. `claude-haiku-5-5` for lower cost and faster replies) |
| `KHAATA_EFFORT` | `low` (default) / `medium` / `high` |
| `DJANGO_SECRET_KEY` | Set a random value in production |
| `LEAD_WEBHOOK_URL` | Optional: POST each demo request here (e.g. a Google Sheet / Zapier webhook) |

## Deploy

- **Vercel:** zero-config Django support (`pyproject.toml` sets the WSGI entrypoint). Add `ANTHROPIC_API_KEY` in Project → Settings → Environment Variables and redeploy.
- **Railway / Render:** uses the `Procfile` (gunicorn).

## Structure

```
chat/assistant.py   Claude conversation + tool loop, fallback content
chat/tools.py       compatibility, savings, lead storage, tool schemas
chat/knowledge.md   facts from khaata.in (only source the bot may state)
chat/views.py       page, /api/chat, /api/lead
chat/templates/     one-page landing page with embedded chat
chat/static/        chat UI (vanilla JS + CSS)
```

Prototype for an internship assignment. Product information is from khaata.in's public pages; items marked
[CONFIRM] in the knowledge base need confirmation from the Khaata team.
