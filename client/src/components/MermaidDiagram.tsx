// client/src/components/MermaidDiagram.tsx
// Renders a Mermaid diagram string using the mermaid library.
// Falls back to a <pre> block if rendering fails.

import { useEffect, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext.js";

interface Props {
  chart: string;
  className?: string;
}

let _mermaidInitialized = false;

async function getMermaid() {
  const mod = await import("mermaid");
  const m = mod.default;
  if (!_mermaidInitialized) {
    m.initialize({ startOnLoad: false, theme: "neutral", securityLevel: "strict" });
    _mermaidInitialized = true;
  }
  return m;
}

export function MermaidDiagram({ chart, className = "" }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { theme } = useTheme();

  useEffect(() => {
    if (!chart.trim() || !containerRef.current) return;
    let cancelled = false;

    getMermaid()
      .then(async (m) => {
        if (cancelled || !containerRef.current) return;
        m.initialize({
          startOnLoad: false,
          theme: theme === "dark" ? "dark" : "neutral",
          securityLevel: "strict",
          fontFamily: "Segoe UI, Helvetica Neue, Arial, sans-serif",
        });
        const id = `mermaid-${Math.random().toString(36).slice(2)}`;
        const { svg } = await m.render(id, chart);
        if (!cancelled && containerRef.current) {
          containerRef.current.innerHTML = svg;
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Diagram render failed");
        }
      });

    return () => { cancelled = true; };
  }, [chart, theme]);

  if (error) {
    return (
      <div className={`rounded-lg border border-amber-200 bg-amber-50 p-3 ${className}`}>
        <p className="text-xs text-amber-700 font-medium mb-1">Diagram could not render</p>
        <pre className="text-xs text-gray-600 whitespace-pre-wrap overflow-auto max-h-40">{chart}</pre>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`mermaid-container overflow-auto rounded-lg bg-gray-50 p-4 ${className}`}
      data-testid="mermaid-diagram"
    />
  );
}
