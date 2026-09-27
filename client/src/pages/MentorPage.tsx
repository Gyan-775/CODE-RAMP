// client/src/pages/MentorPage.tsx
// Screen 3: AI Codebase Mentor (chat interface)

import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useSessionContext } from "../context/SessionContext.js";
import { sendMentorMessage, getMentorHistory, generateCheckQuestion, submitAnswer, updateSessionState } from "../api/client.js";
import { ChatMessage } from "../components/ChatMessage.js";
import { LoadingSpinner } from "../components/LoadingSpinner.js";
import { ErrorBanner } from "../components/ErrorBanner.js";
import type { StoredMessage, Evidence, MentorState } from "../types/index.js";

const STATE_COLORS: Record<MentorState, string> = {
  LEARN: "bg-blue-100 text-blue-700 border-blue-200",
  CHECK: "bg-amber-100 text-amber-700 border-amber-200",
  CONTRIBUTE: "bg-emerald-100 text-emerald-700 border-emerald-200",
};

const STATE_LABELS: Record<MentorState, string> = {
  LEARN: "🎓 Learn Mode — Ask anything about the codebase",
  CHECK: "✅ Check Mode — Knowledge assessment in progress",
  CONTRIBUTE: "🚀 Contribute Mode — Ready for first contribution",
};

export function MentorPage() {
  const navigate = useNavigate();
  const { analysis, session, setSession } = useSessionContext();
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Track the active knowledge-check question ID when in CHECK mode
  const [activeQuestionId, setActiveQuestionId] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const mentorState: MentorState = (session?.mentor_state ?? "LEARN") as MentorState;

  // Load history on mount
  useEffect(() => {
    if (!session) return;
    setHistoryLoading(true);
    getMentorHistory(session.id)
      .then((h) => setMessages(h.messages))
      .catch(() => setMessages([]))
      .finally(() => setHistoryLoading(false));
  }, [session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // State recovery: if the session is in CHECK state but we have no active questionId
  // (e.g. after page refresh or navigation), reset to LEARN so the user can ask freely.
  useEffect(() => {
    if (!session || session.mentor_state !== "CHECK") return;
    // activeQuestionId starts as null — recover to LEARN
    updateSessionState(session.id, "LEARN")
      .then((updated) => setSession(updated))
      .catch(() => {/* server unavailable — ignore, UI still shows correct input guard */});
  }, [session?.id]); // run once per session, not on every activeQuestionId change

  // Scroll to bottom when messages change
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = useCallback(async () => {
    if (!input.trim() || !session || !analysis || loading) return;
    const text = input.trim();
    setInput("");
    setError(null);
    setLoading(true);

    // Optimistically add user message
    const tempUser: StoredMessage = {
      id: Date.now(),
      session_id: session.id,
      role: "user",
      content: text,
      mentor_state: mentorState,
      evidence: null,
      diagram: null,
      created_at: Date.now(),
    };
    setMessages((prev) => [...prev, tempUser]);

    try {
      if (mentorState === "CHECK" && activeQuestionId !== null) {
        // In CHECK mode: submit the answer to the active question
        const evalReply = await submitAnswer(session.id, activeQuestionId, text);
        const feedbackMsg: StoredMessage = {
          id: Date.now() + 1,
          session_id: session.id,
          role: "assistant",
          content: evalReply.content,
          mentor_state: "CHECK",
          evidence: null,
          diagram: null,
          created_at: Date.now() + 1,
        };
        setMessages((prev) => [...prev, feedbackMsg]);
        setActiveQuestionId(null);

        // Automatically get the next question after evaluation
        setTimeout(() => {
          void getNextQuestion();
        }, 800);
      } else {
        // LEARN or CONTRIBUTE mode — free-form message
        const reply = await sendMentorMessage(session.id, text);
        const assistantMsg: StoredMessage = {
          id: Date.now() + 1,
          session_id: session.id,
          role: "assistant",
          content: reply.content,
          mentor_state: reply.mentor_state,
          evidence: JSON.stringify(reply.evidence),
          diagram: reply.diagram,
          created_at: Date.now() + 1,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed. Please try again.");
      setMessages((prev) => prev.filter((m) => m.id !== tempUser.id));
    } finally {
      setLoading(false);
    }
  }, [input, session, analysis, mentorState, activeQuestionId, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const getNextQuestion = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const q = await generateCheckQuestion(session.id);
      if (q.question_id === -1) {
        // All concepts covered — show completion message
        const doneMsg: StoredMessage = {
          id: Date.now(),
          session_id: session.id,
          role: "assistant",
          content: q.content,
          mentor_state: "CHECK",
          evidence: null,
          diagram: null,
          created_at: Date.now(),
        };
        setMessages((prev) => [...prev, doneMsg]);
        setActiveQuestionId(null);
      } else {
        const qMsg: StoredMessage = {
          id: Date.now(),
          session_id: session.id,
          role: "assistant",
          content: q.content,
          mentor_state: "CHECK",
          evidence: null,
          diagram: null,
          created_at: Date.now(),
        };
        setMessages((prev) => [...prev, qMsg]);
        setActiveQuestionId(q.question_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to get next question.");
    } finally {
      setLoading(false);
    }
  }, [session]);

  const switchToCheck = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const updated = await updateSessionState(session.id, "CHECK");
      setSession(updated);
      const q = await generateCheckQuestion(session.id);
      if (q.question_id !== -1) {
        setActiveQuestionId(q.question_id);
      }
      const qMsg: StoredMessage = {
        id: Date.now(),
        session_id: session.id,
        role: "assistant",
        content: q.content,
        mentor_state: "CHECK",
        evidence: null,
        diagram: null,
        created_at: Date.now(),
      };
      setMessages((prev) => [...prev, qMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start knowledge check.");
    } finally {
      setLoading(false);
    }
  }, [session, setSession]);

  const switchToLearn = useCallback(async () => {
    if (!session) return;
    try {
      const updated = await updateSessionState(session.id, "LEARN");
      setSession(updated);
    } catch { /* ignore */ }
  }, [session, setSession]);

  if (!analysis || !session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-gray-50">
        <p className="text-gray-500 mb-3">No active session.</p>
        <button onClick={() => navigate("/")} className="bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm">
          Start Analysis
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-gray-50 overflow-hidden">
      {/* State banner */}
      <div className={`shrink-0 border-b px-4 py-2 flex items-center justify-between ${STATE_COLORS[mentorState]}`}>
        <p className="text-sm font-medium">{STATE_LABELS[mentorState]}</p>
        <div className="flex gap-2">
          {mentorState === "LEARN" && (
            <button
              onClick={switchToCheck}
              className="text-xs bg-white border border-amber-300 text-amber-700 rounded px-2 py-1 hover:bg-amber-50 transition-colors"
            >
              Switch to Check Mode
            </button>
          )}
          {mentorState === "CHECK" && (
            <button
              onClick={switchToLearn}
              className="text-xs bg-white border border-blue-300 text-blue-700 rounded px-2 py-1 hover:bg-blue-50 transition-colors"
            >
              Back to Learn
            </button>
          )}
          {mentorState === "CONTRIBUTE" && (
            <button
              onClick={() => navigate("/contribution")}
              className="text-xs bg-white border border-emerald-300 text-emerald-700 rounded px-2 py-1 hover:bg-emerald-50 transition-colors"
            >
              View Contribution →
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-auto px-4 py-4">
        {historyLoading ? (
          <LoadingSpinner label="Loading conversation history…" />
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <p className="text-3xl mb-3">🤖</p>
            <p className="text-gray-600 font-medium">AI Codebase Mentor</p>
            <p className="text-sm text-gray-400 mt-1 max-w-sm">
              Ask me anything about{" "}
              <strong>{analysis.repo.owner}/{analysis.repo.name}</strong>.
              Try: "How does authentication work?" or "Show me the request flow."
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            let evidence: Evidence[] = [];
            if (msg.evidence) {
              try { evidence = JSON.parse(msg.evidence) as Evidence[]; } catch { /* ignore */ }
            }
            return <ChatMessage key={msg.id} message={msg} evidence={evidence} />;
          })
        )}

        {loading && (
          <div className="flex justify-start mb-4">
            <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
              <div className="flex gap-1 items-center">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4">
            <ErrorBanner message={error} onRetry={() => setError(null)} />
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-gray-200 bg-white px-4 py-3">
        {mentorState === "CHECK" && activeQuestionId === null && !loading && (
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs text-amber-600">No active question. Get the next concept to check.</p>
            <button
              onClick={() => void getNextQuestion()}
              className="text-xs bg-amber-50 border border-amber-300 text-amber-700 rounded px-2 py-1 hover:bg-amber-100"
            >
              Next Question
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }}
            placeholder={
              mentorState === "CHECK" && activeQuestionId !== null
                ? "Type your answer to the question above…"
                : mentorState === "CHECK"
                ? "Click 'Next Question' to get a question first"
                : "Ask about the codebase (e.g. How does routing work?)"
            }
            className="flex-1 rounded-xl border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            disabled={loading || (mentorState === "CHECK" && activeQuestionId === null)}
            data-testid="mentor-input"
          />
          <button
            onClick={() => void sendMessage()}
            disabled={loading || !input.trim() || (mentorState === "CHECK" && activeQuestionId === null)}
            className="bg-indigo-600 text-white rounded-xl px-4 py-2 text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
          >
            {loading ? "…" : "Send"}
          </button>
        </div>
      </div>
    </div>
  );
}
