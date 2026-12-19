// client/src/context/SessionContext.tsx
// Provides the active session + analysis data to all pages via React context.

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";
import type { AnalyzeResponse, Session } from "../types/index.js";
import { apiRequestUrl } from "../api/client.js";

interface SessionContextValue {
  analysis: AnalyzeResponse | null;
  session: Session | null;
  sessionValid: boolean;
  setAnalysis: (a: AnalyzeResponse) => void;
  setSession: (s: Session) => void;
  clearSession: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [analysis, setAnalysisState] = useState<AnalyzeResponse | null>(() => {
    // Restore from localStorage on mount
    try {
      const raw = localStorage.getItem("cr_analysis");
      return raw ? (JSON.parse(raw) as AnalyzeResponse) : null;
    } catch {
      return null;
    }
  });

  const [session, setSessionState] = useState<Session | null>(() => {
    try {
      const raw = localStorage.getItem("cr_session");
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  });

  // Track whether the restored session is confirmed valid on the server
  const [sessionValid, setSessionValid] = useState(false);

  // On mount, validate restored session against the server
  useEffect(() => {
    if (!session) {
      setSessionValid(false);
      return;
    }
    let requestUrl: string;
    try {
      requestUrl = apiRequestUrl(`/api/session/${session.id}`);
    } catch {
      setSessionValid(true);
      return;
    }
    // Validate that the session still exists on the server
    fetch(requestUrl)
      .then((r) => r.json())
      .then((raw: unknown) => {
        const body = raw as { data: Session | null; error: string | null };
        if (body.data) {
          // Sync the latest session state from server
          setSessionState(body.data);
          localStorage.setItem("cr_session", JSON.stringify(body.data));
          setSessionValid(true);
        } else {
          // Session no longer exists on server — clear stale data
          setAnalysisState(null);
          setSessionState(null);
          localStorage.removeItem("cr_analysis");
          localStorage.removeItem("cr_session");
          setSessionValid(false);
        }
      })
      .catch(() => {
        // Server unavailable — keep cached data, mark as unvalidated
        setSessionValid(true); // optimistic: allow offline-style use
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setAnalysis = useCallback((a: AnalyzeResponse) => {
    setAnalysisState(a);
    localStorage.setItem("cr_analysis", JSON.stringify(a));
  }, []);

  const setSession = useCallback((s: Session) => {
    setSessionState(s);
    localStorage.setItem("cr_session", JSON.stringify(s));
    setSessionValid(true);
  }, []);

  const clearSession = useCallback(() => {
    setAnalysisState(null);
    setSessionState(null);
    localStorage.removeItem("cr_analysis");
    localStorage.removeItem("cr_session");
    setSessionValid(false);
  }, []);

  return (
    <SessionContext.Provider value={{ analysis, session, sessionValid, setAnalysis, setSession, clearSession }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSessionContext(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSessionContext must be used within SessionProvider");
  return ctx;
}
