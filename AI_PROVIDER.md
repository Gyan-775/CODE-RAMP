# AI providers

NVIDIA is the primary provider, followed by Gemini, Groq, and optional local
Ollama. Configure providers in the server-only `.env` file:

```env
AI_PROVIDER=nvidia
NVIDIA_API_KEY=
NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
NVIDIA_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
GEMINI_API_KEY=
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
GEMINI_MODEL=gemini-3.8-flash
AI_FALLBACK_PROVIDER=gemini
AI_FALLBACK_ENABLED=true
AI_REQUEST_TIMEOUT=60000
AI_MAX_CONCURRENCY=1
AI_RPM_LIMIT=10
GROQ_API_KEY=
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_MODEL=llama-3.1-8b-instant
OLLAMA_BASE_URL=http://localhost:11434/v1
OLLAMA_MODEL=
```

Fallback is used for timeouts, network failures, 408/409/429, and 5xx
responses. Authentication, authorization, invalid-request, model-not-found,
and configuration errors do not retry that provider. Quota exhaustion places a
provider in cooldown so repeated requests proceed to the next provider.

For the optional local FreeLLMAPI OpenAI-compatible gateway:

```env
AI_PROVIDER=freellmapi
AI_API_KEY=local
FREELLMAPI_BASE_URL=http://127.0.0.1:31415/v1
FREELLMAPI_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
```

Keep all provider keys only in the server environment. Never use a `VITE_`
variable for them. The router deduplicates identical in-flight requests,
limits provider concurrency/RPM, and never logs prompts, source code, or keys.

Set `AI_PROVIDER=freellmapi`, `AI_PROVIDER=nvidia`, `AI_PROVIDER=gemini`, or
`AI_PROVIDER=watsonx` to explicitly select another primary provider.
`USE_DEMO=true` bypasses all external AI and GitHub calls.
