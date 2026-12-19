# Performance

GitHub tree/config requests already run in parallel. Architecture and setup AI
requests use a bounded in-memory TTL cache and stable provider/model/prompt/input
keys. Concurrent identical requests share one in-flight promise. Entries expire
after five minutes and are capped to prevent unbounded memory growth.

Mentor conversations are user-specific and are intentionally not globally cached.
Prompts use bounded repository digests, recent conversation history, token budgets,
and provider-side message/output limits. External calls have abort timeouts and
bounded exponential backoff with jitter.
