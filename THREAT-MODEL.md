# Threat model

Assets: provider keys, GitHub tokens, repository context, learner messages, session
state, and SQLite data. Trust boundaries are the browser/API boundary, API/provider
boundary, GitHub/upstream boundary, and API/database boundary.

Primary threats are credential exposure, prompt injection, abusive AI spend, SSRF,
oversized requests, unauthorized session access, SQL injection, and provider error
leakage. Mitigations include server-only secrets, fixed trusted upstream URLs,
bounded input/output, rate limits, prompt trust separation, prepared statements,
safe errors, and security headers.

The current deployment is designed for local/single-user use. A production
multi-user deployment still requires authenticated session ownership and durable
distributed rate limiting.
