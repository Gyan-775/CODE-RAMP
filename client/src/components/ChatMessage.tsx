import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Highlight, themes } from "prism-react-renderer";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faTerminal,
  faCopy,
  faThumbsUp,
  faThumbsDown,
  faRotate,
  faBookmark,
  faRoad,
  faFileCode,
} from "@fortawesome/free-solid-svg-icons";
import type { Evidence, StoredMessage } from "../types/index.js";
import { MermaidDiagram } from "./MermaidDiagram.js";
import { parseMentorEnvelope } from "../../../shared/src/mentorResponse.js";

interface Props {
  message: StoredMessage;
  evidence?: Evidence[];
  streaming?: boolean;
  toolsState?: string;
  onRetry?: () => void;
}

function parseMentorContent(raw: string): { markdown: string; sources: Evidence[] } {
  const parsed = parseMentorEnvelope(raw);
  const metadata = parsed?.sources ?? parsed?.evidence;
  const sources = Array.isArray(metadata)
    ? metadata.flatMap((source): Evidence[] => {
        if (
          typeof source !== "object" ||
          source === null ||
          !("file" in source) ||
          typeof source.file !== "string" ||
          !("reason" in source) ||
          typeof source.reason !== "string"
        ) {
          return [];
        }
        return [{
          file: source.file,
          symbol: "symbol" in source && typeof source.symbol === "string" ? source.symbol : null,
          reason: source.reason,
        }];
      })
    : [];
  return { markdown: parsed?.answer ?? raw, sources };
}

function CopyButton({ getText, label = "Copy" }: { getText: () => string; label?: string }) {
  return (
    <button
      type="button"
      className="mentor-icon-button"
      onClick={() => void navigator.clipboard?.writeText(getText())}
      aria-label={label}
    >
      <FontAwesomeIcon icon={faCopy} />
      <span>{label}</span>
    </button>
  );
}

export function ChatMessage({ message, evidence = [], streaming = false, toolsState, onRetry }: Props) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="mentor-user-message" data-testid="chat-message">
        <div className="mentor-user-bubble">{message.content}</div>
        <time className="mentor-message-time">
          {new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </time>
      </div>
    );
  }

  const parsed = parseMentorContent(message.content);
  const sources = parsed.sources.length > 0 ? parsed.sources : evidence;
  const markdown = parsed.markdown;

  return (
    <article className="mentor-answer" data-testid="chat-message">
      <div className="mentor-answer-meta">
        <div className="mentor-avatar"><FontAwesomeIcon icon={faTerminal} /></div>
        <span>Mentor</span>
        <span aria-hidden="true">·</span>
        <time>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
        {sources.length > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span>{sources.length} sources</span>
          </>
        )}
        {streaming && <span className="mentor-stream-cursor" aria-label="Streaming" />}
      </div>

      {toolsState && (
        <div className="mentor-tools-state">
          <span className="mentor-spinner" />
          <span>{toolsState}</span>
        </div>
      )}

      {onRetry && (
        <div className="mentor-error-banner">
          <span>Could not complete this answer.</span>
          <button type="button" onClick={onRetry}>Retry</button>
        </div>
      )}

      <div className="mentor-markdown">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            h1: ({ children }) => <h1 className="mentor-h1">{children}</h1>,
            h2: ({ children }) => <h2 className="mentor-h2">{children}</h2>,
            h3: ({ children }) => {
              const text = typeof children === "string" ? children : String(children);
              const recommendation = /^(\d+)\.\s+(.+)/.exec(text);
              return recommendation
                ? (
                  <h3 className="mentor-recommendation-heading">
                    <span className="mentor-recommendation-number">{(recommendation[1] ?? "1").padStart(2, "0")}</span>
                    <span>{recommendation[2] ?? ""}</span>
                    <span className="mentor-impact-pill">MEDIUM</span>
                  </h3>
                )
                : <h3 className="mentor-h3">{children}</h3>;
            },
            p: ({ children }) => <p className="mentor-p">{children}</p>,
            strong: ({ children }) => <strong className="mentor-strong">{children}</strong>,
            em: ({ children }) => <em className="mentor-em">{children}</em>,
            blockquote: ({ children }) => <blockquote className="mentor-blockquote">{children}</blockquote>,
            hr: () => <hr className="mentor-hr" />,
            ul: ({ children }) => <ul className="mentor-ul">{children}</ul>,
            ol: ({ children }) => <ol className="mentor-ol">{children}</ol>,
            li: ({ children }) => <li className="mentor-li">{children}</li>,
            a: ({ href, children }) => <a className="mentor-link" href={href}>{children}</a>,
            code: ({ className, children, ...props }) => {
              const match = /language-(\w+)/.exec(className || "");
              const code = String(children).replace(/\n$/, "");
              const isInline = !match && !String(children).includes("\n");
              if (isInline) return <code className="mentor-inline-code" {...props}>{children}</code>;
              const language = match?.[1] || "text";
              return (
                <div className="mentor-code-block">
                  <div className="mentor-code-header">
                    <span>{language === "text" ? "Code snippet" : language}</span>
                    <div>
                      <button type="button" onClick={() => void navigator.clipboard?.writeText(code)}>
                        <FontAwesomeIcon icon={faCopy} /> Copy
                      </button>
                    </div>
                  </div>
                  <Highlight theme={themes.vsDark} code={code} language={(language as never)}>
                    {({ tokens, getLineProps, getTokenProps }) => (
                      <pre className="mentor-code-body">
                        {tokens.map((line, lineIndex) => (
                          <div key={lineIndex} {...getLineProps({ line })} className="mentor-code-line">
                            <span className="mentor-code-number">{lineIndex + 1}</span>
                            <code>
                              {line.map((token, tokenIndex) => (
                                <span key={tokenIndex} {...getTokenProps({ token })} />
                              ))}
                            </code>
                          </div>
                        ))}
                      </pre>
                    )}
                  </Highlight>
                </div>
              );
            },
            table: ({ children }) => (
              <div className="mentor-table-shell">
                <div className="mentor-table-toolbar">
                  <span>Table</span>
                  <CopyButton
                    label="Copy as Markdown"
                    getText={() => {
                      const table = document.querySelector(".mentor-table-shell table");
                      if (!table) return "";
                      const rows = Array.from(table.querySelectorAll("tr"));
                      return rows.map((row) =>
                        "|" + Array.from(row.querySelectorAll("th,td")).map((cell) => ` ${cell.textContent?.trim() ?? ""} `).join("|") + "|",
                      ).join("\n");
                    }}
                  />
                </div>
                <div className="mentor-table-wrap"><table className="mentor-table">{children}</table></div>
              </div>
            ),
          }}
        >
          {markdown}
        </ReactMarkdown>
      </div>

      {sources.length > 0 && (
        <div className="mentor-sources" data-testid="evidence-list">
          <div className="mentor-sources-title">Sources</div>
          <div className="mentor-source-list">
            {sources.map((source, index) => (
              <button
                key={`${source.file}-${index}`}
                className="mentor-source-chip"
                type="button"
                title={source.reason}
              >
                <span className="mentor-source-index">[{index + 1}]</span>
                <FontAwesomeIcon icon={faFileCode} />
                <code>{source.file}</code>
                {source.symbol && <span className="mentor-source-symbol">{source.symbol}</span>}
                <span>{source.reason}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {message.diagram && (
        <MermaidDiagram chart={message.diagram} />
      )}

      <div className="mentor-answer-actions">
        <button type="button" aria-label="Copy answer"><FontAwesomeIcon icon={faCopy} /></button>
        <button type="button" aria-label="Helpful"><FontAwesomeIcon icon={faThumbsUp} /></button>
        <button type="button" aria-label="Not helpful"><FontAwesomeIcon icon={faThumbsDown} /></button>
        <button type="button" aria-label="Regenerate"><FontAwesomeIcon icon={faRotate} /></button>
        <span className="mentor-action-divider" />
        <button type="button"><FontAwesomeIcon icon={faBookmark} /> Save to notes</button>
        <button type="button"><FontAwesomeIcon icon={faRoad} /> Add to roadmap</button>
      </div>
    </article>
  );
}
