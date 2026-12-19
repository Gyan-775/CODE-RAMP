import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faTerminal, faPlus, faArrowRight, faTrash, faCheck, faXmark } from "@fortawesome/free-solid-svg-icons";
import { useSessionContext } from "../context/SessionContext.js";
import { sendMentorMessage, getMentorHistory, clearMentorHistory } from "../api/client.js";
import { ChatMessage } from "../components/ChatMessage.js";
import type { Evidence, StoredMessage } from "../types/index.js";

export function MentorPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, analysis } = useSessionContext();
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [thinkingStep, setThinkingStep] = useState("Tracing the repository context");
  const [revealing, setRevealing] = useState<{ id: number; full: string; visible: string } | null>(null);
  const [preferTables, setPreferTables] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);

  const navigationState = typeof location.state === "object" && location.state !== null
    ? location.state as { mentorPrompt?: unknown }
    : null;
  const mentorPrompt = typeof navigationState?.mentorPrompt === "string" ? navigationState.mentorPrompt : null;

  useEffect(() => {
    if (!mentorPrompt?.trim()) return;
    setInput(mentorPrompt);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, mentorPrompt, navigate]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setHistoryError(null);
    getMentorHistory(session.id)
      .then((history) => { if (active) setMessages(history.messages); })
      .catch((error: unknown) => {
        if (active) setHistoryError(error instanceof Error ? error.message : "Could not load conversation history.");
      });
    return () => { active = false; };
  }, [session?.id, historyReloadKey]);

  useEffect(() => {
    if (!revealing) return;
    if (revealing.visible.length >= revealing.full.length) {
      setRevealing(null);
      return;
    }

    const remaining = revealing.full.slice(revealing.visible.length);
    const word = remaining.match(/^(\s*)(\S+)/);
    const chunk = word ? `${word[1]}${word[2]} ` : revealing.full[revealing.visible.length] ?? "";
    const pauses = /[.!?。！？]$/.test(chunk) ? 220 : 34;
    const timer = window.setTimeout(() => {
      setRevealing((current) => current?.id === revealing.id
        ? { ...current, visible: revealing.full.slice(0, revealing.visible.length + chunk.length) }
        : current);
    }, pauses);
    return () => window.clearTimeout(timer);
  }, [revealing]);

  async function send(messageToSend = input) {
    if (!session || !messageToSend.trim() || loading) return;
    const text = messageToSend.trim();
    setInput("");
    setLoading(true);
    setFailedMessage(null);
    setSendError(null);
    setThinkingStep("Reading the relevant files");
    const now = Date.now();
    setMessages((current) => [...current, {
      id: now,
      session_id: session.id,
      role: "user",
      content: text,
      mentor_state: "LEARN",
      evidence: null,
      diagram: null,
      created_at: now,
    }]);

    const firstStep = window.setTimeout(() => setThinkingStep("Connecting symbols and data flow"), 700);
    const secondStep = window.setTimeout(() => setThinkingStep("Preparing a focused answer"), 1500);
    try {
      const reply = await sendMentorMessage(session.id, text);
      window.clearTimeout(firstStep);
      window.clearTimeout(secondStep);
      const assistantMessage: StoredMessage = {
        id: now + 1,
        session_id: session.id,
        role: "assistant",
        content: reply.content,
        mentor_state: reply.mentor_state,
        evidence: JSON.stringify(reply.evidence || []),
        diagram: reply.diagram,
        created_at: now + 1,
      };
      setMessages((current) => [...current, assistantMessage]);
      setRevealing({ id: assistantMessage.id, full: assistantMessage.content, visible: "" });
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Could not complete this answer.");
      setFailedMessage(text);
    } finally {
      window.clearTimeout(firstStep);
      window.clearTimeout(secondStep);
      setLoading(false);
    }
  }

  async function clearChat() {
    if (!session) return;
    try {
      await clearMentorHistory(session.id);
      setMessages([]);
      setConfirmClear(false);
      setSendError(null);
      setFailedMessage(null);
      setRevealing(null);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Could not clear conversation history.");
    }
  }

  const starters: Array<[string, string]> = [
    ["Everyday question", "Why is the sky blue?"],
    ["Learn something", "Explain recursion with a simple example."],
    ["This repository", "How does data move through this repository?"],
  ];
  const referencedFiles = new Map<string, number>();
  for (const message of messages) {
    if (message.role !== "assistant" || !message.evidence) continue;
    try {
      const evidence = JSON.parse(message.evidence) as Evidence[];
      if (!Array.isArray(evidence)) continue;
      for (const source of evidence) {
        if (typeof source.file === "string") {
          referencedFiles.set(source.file, (referencedFiles.get(source.file) ?? 0) + 1);
        }
      }
    } catch {
      // Older history may contain malformed evidence; keep rendering the answer.
    }
  }

  return (
    <div className="mentor-layout">
      <section className="mentor-thread">
        <header className="mentor-header">
          <div>
            <h1>Mentor</h1>
          </div>
          <div className="mentor-thread-actions">
            <button className="button ghost" onClick={() => setConfirmClear(true)}>
              <FontAwesomeIcon icon={faPlus} /> New thread
            </button>
            {!confirmClear ? (
              <button
                className="button ghost mentor-clear-button"
                disabled={messages.length === 0}
                onClick={() => setConfirmClear(true)}
              >
                <FontAwesomeIcon icon={faTrash} /> Clear chat
              </button>
            ) : (
              <div className="clear-chat-confirm" aria-label="Confirm clear chat">
                <span>Delete saved conversation history?</span>
                <button type="button" className="confirm-yes" aria-label="Confirm clear chat" onClick={() => void clearChat()}>
                  <FontAwesomeIcon icon={faCheck} />
                </button>
                <button type="button" className="confirm-no" aria-label="Cancel clear chat" onClick={() => setConfirmClear(false)}>
                  <FontAwesomeIcon icon={faXmark} />
                </button>
              </div>
            )}
          </div>
        </header>

        <div className="mentor-messages">
          {historyError && (
            <div className="mentor-error-banner">
              <span>{historyError}</span>
              <button type="button" onClick={() => setHistoryReloadKey((key) => key + 1)}>Retry</button>
            </div>
          )}
          {messages.length === 0 ? (
            <div className="mentor-empty">
              <div className="mentor-empty-icon"><FontAwesomeIcon icon={faTerminal} /></div>
              <h2>Start a conversation</h2>
              <p>Ask about everyday topics, ideas, learning, programming, or {analysis?.repo.name || "your repository"}.</p>
              <div className="starter-grid">
                {starters.map(([group, prompt]) => (
                  <button key={prompt} onClick={() => setInput(prompt)}>
                    <span>{group}</span><b>{prompt}</b><FontAwesomeIcon icon={faArrowRight} />
                  </button>
                ))}
              </div>
            </div>
          ) : messages.map((message) => {
            let evidence: Evidence[] = [];
            if (message.evidence) {
              try { evidence = JSON.parse(message.evidence) as Evidence[]; } catch { /* Use the answer alone for legacy rows. */ }
            }
            const visible = revealing?.id === message.id ? revealing.visible : message.content;
            return (
              <div key={message.id} className="mentor-rendered-message">
                <ChatMessage
                  message={visible === message.content ? message : { ...message, content: visible }}
                  evidence={evidence}
                  streaming={revealing?.id === message.id}
                />
              </div>
            );
          })}

          {sendError && (
            <div className="mentor-error-banner">
              <span>{sendError}</span>
              {failedMessage && <button type="button" onClick={() => void send(failedMessage)}>Retry</button>}
            </div>
          )}
          {loading && (
            <div className="mentor-thinking">
              <div className="mentor-avatar"><FontAwesomeIcon icon={faTerminal} /></div>
              <div>
                <div className="thinking-label">{thinkingStep}</div>
                <div className="thinking-dots" aria-label="Preparing response"><i /><i /><i /></div>
              </div>
            </div>
          )}
        </div>

        <div className="suggested-prompts">
          {["Explain a concept simply", "Brainstorm a project idea", "Trace the request flow"].map((prompt) => (
            <button key={prompt} onClick={() => setInput(prompt)}>{prompt}</button>
          ))}
        </div>
        <div className="composer">
          <textarea
            rows={2}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="Ask anything or type @ to reference a file"
          />
          <div className="composer-footer">
            <div className="composer-left">
              <button type="button" className="composer-file-button">@ File</button>
              <span className="context-chip">Repo context · {analysis?.importantFiles.length ?? 0} files</span>
            </div>
            <button
              type="button"
              className={`mentor-table-toggle ${preferTables ? "active" : ""}`}
              onClick={() => setPreferTables((current) => !current)}
            >
              <i /> Prefer tables
            </button>
            <button className="button primary" disabled={!input.trim() || loading} onClick={() => void send()}>
              Send <kbd>⏎</kbd>
            </button>
          </div>
        </div>
        <p className="composer-citation">Repository answers cite evidence when available.</p>
      </section>

      <aside className="mentor-context">
        <section className="context-section">
          <h2>Conversation</h2>
          <p>{messages.length} saved messages</p>
        </section>
        <section className="context-section">
          <h2>Repository overview</h2>
          <p>{analysis?.architecture.summary || "Repository context is unavailable."}</p>
        </section>
        <section className="context-section">
          <h2>Files cited in answers</h2>
          <div className="reference-list">
            {Array.from(referencedFiles.entries()).map(([file, count]) => (
              <div key={file}><code>{file}</code><b className="mono">{count}</b></div>
            ))}
            {referencedFiles.size === 0 && <p>No file citations yet.</p>}
          </div>
        </section>
        <section className="context-section">
          <h2>Saved answers</h2>
          <p>Saved answers are not available for this session.</p>
        </section>
      </aside>
    </div>
  );
}
