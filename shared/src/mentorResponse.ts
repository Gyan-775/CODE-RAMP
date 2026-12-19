export interface ParsedMentorEnvelope {
  answer: string;
  evidence?: unknown;
  sources?: unknown;
  diagram?: unknown;
}

const ANSWER_KEYS = ["answer", "response", "content", "text"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function findEnvelope(value: unknown, depth = 0): ParsedMentorEnvelope | null {
  if (!isRecord(value) || depth > 3) return null;

  for (const key of ANSWER_KEYS) {
    const candidate = value[key];
    if (typeof candidate === "string" && candidate.trim()) {
      return {
        answer: candidate,
        ...(value.evidence !== undefined ? { evidence: value.evidence } : {}),
        ...(value.sources !== undefined ? { sources: value.sources } : {}),
        ...(value.diagram !== undefined ? { diagram: value.diagram } : {}),
      };
    }
    if (isRecord(candidate)) {
      const nested = findEnvelope(candidate, depth + 1);
      if (nested) return nested;
    }
  }

  return null;
}

function parseJsonCandidate(source: string): unknown | null {
  try {
    return JSON.parse(source) as unknown;
  } catch {
    const start = source.startsWith("{") ? 0 : -1;
    if (start < 0) return null;

    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < source.length; index += 1) {
      const character = source[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === "\"") inString = false;
        continue;
      }
      if (character === "\"") inString = true;
      else if (character === "{") depth += 1;
      else if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(source.slice(start, index + 1)) as unknown;
          } catch {
            return null;
          }
        }
      }
    }
    return null;
  }
}

export function parseMentorEnvelope(raw: string): ParsedMentorEnvelope | null {
  let source = raw.trim();
  if (!source) return null;

  const fenced = source.match(/^```(?:json|markdown|text)?\s*([\s\S]*?)\s*```$/i);
  const wasFenced = Boolean(fenced?.[1]);
  if (fenced?.[1]) source = fenced[1].trim();

  const parsed = parseJsonCandidate(source);
  const completeEnvelope = findEnvelope(parsed);
  if (completeEnvelope) {
    const record = isRecord(parsed) ? parsed : {};
    const hasMetadata = ["evidence", "sources", "diagram"].some((key) => key in record);
    if (!wasFenced || hasMetadata) return completeEnvelope;
    return null;
  }

  if (wasFenced) return null;

  if (!/^\s*(?:\{\s*)?"(?:answer|response|content|text)"\s*:/i.test(source)) {
    return null;
  }

  let fragment = source;
  if (!fragment.startsWith("{")) fragment = `{${fragment}`;
  if (!fragment.endsWith("}")) fragment = `${fragment}}`;
  try {
    return findEnvelope(JSON.parse(fragment) as unknown);
  } catch {
    return null;
  }
}
