# API security and AI endpoints

All endpoints are served by the backend under `/api`. Responses use
`{ data: value, error: string | null }`. JSON requests are limited to 64 KB.

AI-consuming endpoints include repository analysis, mentor messages, knowledge
checks, and contribution generation. They are rate-limited more strictly than
read-only endpoints. Invalid or oversized input returns `400`; throttling returns
`429`; provider failures are normalized to safe messages.

Provider credentials and upstream authorization headers are never accepted from
the browser and are never returned in API responses.
