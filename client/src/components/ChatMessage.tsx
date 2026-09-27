// client/src/components/ChatMessage.tsx
// Renders a single mentor or user message with optional evidence cards and Mermaid diagram.

import { MermaidDiagram } from "./MermaidDiagram.js";
import type { StoredMessage, Evidence } from "../types/index.js";

interface Props {
  message: StoredMessage;
  /** Parsed evidence from message.evidence JSON (passed in by parent) */
  evidence?: Evidence[];
}

function EvidenceCard({ ev }: { ev: Evidence }) {
  return (
    <div className="mt-2 rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-blue-500">📄</span>
        <code className="font-mono text-xs text-blue-800">{ev.file}</code>
        {ev.symbol && (
          <>
            <span className="text-blue-300">·</span>
            <code className="font-mono text-xs text-blue-600">{ev.symbol}</code>
          </>
        )}
      </div>
      <p className="mt-1 text-xs text-blue-700">{ev.reason}</p>
    </div>
  );
}

export function ChatMessage({ message, evidence = [] }: Props) {
  const isUser = message.role === "user";

  // Parse diagram if present
  let diagram: string | null = null;
  if (message.diagram) diagram = message.diagram;

  return (
    <div
      className={`flex ${isUser ? "justify-end" : "justify-start"} mb-4`}
      data-testid="chat-message"
    >
      <div
        className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${
          isUser
            ? "bg-indigo-600 text-white rounded-br-sm"
            : "bg-white border border-gray-200 text-gray-800 rounded-bl-sm"
        }`}
      >
        {/* Main content */}
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>

        {/* Evidence cards (assistant only) */}
        {!isUser && evidence.length > 0 && (
          <div className="mt-2 space-y-1" data-testid="evidence-list">
            {evidence.map((ev, i) => (
              <EvidenceCard key={i} ev={ev} />
            ))}
          </div>
        )}

        {/* Mermaid diagram (assistant only) */}
        {!isUser && diagram && (
          <MermaidDiagram chart={diagram} className="mt-3" />
        )}

        {/* Timestamp */}
        <p className={`mt-1 text-right text-xs ${isUser ? "text-indigo-200" : "text-gray-400"}`}>
          {new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </p>
      </div>
    </div>
  );
}
