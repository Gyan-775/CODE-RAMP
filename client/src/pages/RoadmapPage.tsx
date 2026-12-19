import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowRight, faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { generateCheckQuestion, getProgress, submitAnswer } from "../api/client.js";
import { useSessionContext } from "../context/SessionContext.js";
import type { CheckReply, EvaluationReply, KnowledgeConcept } from "../types/index.js";

function conceptLabel(conceptKey: string): string {
  return conceptKey
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function conceptStatus(status: KnowledgeConcept["status"]): string {
  if (status === "unknown") return "Not assessed";
  if (status === "partial" || status === "gap") return "Needs practice";
  if (status === "learning") return "In progress";
  return "Understood";
}

export function RoadmapPage() {
  const navigate = useNavigate();
  const { analysis, session } = useSessionContext();
  const [concepts, setConcepts] = useState<KnowledgeConcept[]>([]);
  const [overallScore, setOverallScore] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quizQuestion, setQuizQuestion] = useState<CheckReply | null>(null);
  const [quizAnswer, setQuizAnswer] = useState("");
  const [quizResult, setQuizResult] = useState<EvaluationReply | null>(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setLoading(true);
    setError(null);
    getProgress(session.id)
      .then((progress) => {
        if (!active) return;
        setConcepts(progress.concepts);
        setOverallScore(progress.overallScore);
      })
      .catch((loadError: unknown) => {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load learning progress.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session?.id]);

  async function startQuiz() {
    if (!session || quizBusy) return;
    setQuizBusy(true);
    setQuizError(null);
    setQuizResult(null);
    setQuizAnswer("");
    setQuizQuestion(null);
    try {
      setQuizQuestion(await generateCheckQuestion(session.id));
    } catch (quizLoadError) {
      setQuizError(quizLoadError instanceof Error ? quizLoadError.message : "Could not load a repository quiz question.");
    } finally {
      setQuizBusy(false);
    }
  }

  async function submitQuizAnswer() {
    if (!session || !quizQuestion || quizQuestion.question_id < 1 || !quizAnswer.trim() || quizBusy) return;
    setQuizBusy(true);
    setQuizError(null);
    try {
      const result = await submitAnswer(session.id, quizQuestion.question_id, quizAnswer.trim());
      setQuizResult(result);
      try {
        const progress = await getProgress(session.id);
        setConcepts(progress.concepts);
        setOverallScore(progress.overallScore);
      } catch {
        setQuizError("Your answer was recorded, but the roadmap could not refresh. Try reloading this page.");
      }
    } catch (answerError) {
      setQuizError(answerError instanceof Error ? answerError.message : "Could not submit your answer.");
    } finally {
      setQuizBusy(false);
    }
  }

  function askMentorAboutQuestion() {
    if (!quizQuestion || quizQuestion.question_id < 1) return;
    const repository = `${analysis?.repo.owner ?? ""}/${analysis?.repo.name ?? "repository"}`;
    const mentorPrompt = [
      `I'm practicing ${conceptLabel(quizQuestion.concept_key)} in ${repository}.`,
      `Quiz question: ${quizQuestion.content.slice(0, 1800)}`,
      quizAnswer.trim()
        ? `${quizResult ? "My answer" : "My current thinking"}: ${quizAnswer.trim().slice(0, 1000)}`
        : "",
      "Please explain the relevant idea using this repository and help me understand what to look for.",
    ].filter(Boolean).join("\n\n").slice(0, 3900);
    navigate("/mentor", { state: { mentorPrompt } });
  }

  if (!analysis) {
    return (
      <div className="page">
        <div className="empty-state card">
          <h3>No repository selected</h3>
          <p>Import a repository to build a learning path from your progress.</p>
          <button className="button primary" onClick={() => navigate("/")}>Import repository</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page roadmap-page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Learning roadmap</h1>
          <p className="page-subtitle">{analysis.repo.owner}/{analysis.repo.name}</p>
        </div>
        {overallScore !== null && <div className="roadmap-progress"><span className="mono">Overall score {overallScore}%</span></div>}
      </div>
      {loading && <section className="card card-body" role="status">Loading learning progress…</section>}
      {error && <section className="card card-body" role="alert">{error}</section>}
      {!loading && !error && (
        <>
          <section className="card roadmap-quiz" aria-labelledby="roadmap-quiz-title">
            <div className="card-header">
              <div>
                <h2 className="card-title" id="roadmap-quiz-title">Repository quiz</h2>
                <p>Practice concepts using questions generated for {analysis.repo.owner}/{analysis.repo.name}.</p>
              </div>
              {(!quizQuestion || quizQuestion.question_id === -1) && (
                <button className="button primary" onClick={() => void startQuiz()} disabled={!session || quizBusy}>
                  {quizBusy ? "Loading…" : quizResult ? "Next question" : quizQuestion?.question_id === -1 ? "Review again" : "Start quiz"}
                </button>
              )}
            </div>
            {quizError && <p className="roadmap-quiz-error" role="alert">{quizError}</p>}
            {quizBusy && <p className="roadmap-quiz-status" role="status">Preparing a question from this repository…</p>}
            {quizQuestion && (
              <div className="card-body roadmap-quiz-body">
                {quizQuestion.question_id === -1 ? (
                  <div className="roadmap-quiz-complete">
                    <FontAwesomeIcon icon={faCircleCheck} />
                    <p>{quizQuestion.content}</p>
                  </div>
                ) : (
                  <>
                    <div className="roadmap-quiz-question">
                      <span>{conceptLabel(quizQuestion.concept_key)}</span>
                      <p>{quizQuestion.content}</p>
                    </div>
                    {!quizResult ? (
                      <>
                        <label className="sr-only" htmlFor="roadmap-quiz-answer">Your answer</label>
                        <textarea
                          id="roadmap-quiz-answer"
                          className="roadmap-quiz-answer"
                          value={quizAnswer}
                          onChange={(event) => setQuizAnswer(event.target.value)}
                          placeholder="Write your answer using what you have learned about this repository…"
                          rows={3}
                        />
                        <div className="roadmap-quiz-actions">
                          <button
                            className="button primary"
                            onClick={() => void submitQuizAnswer()}
                            disabled={!quizAnswer.trim() || quizBusy}
                          >
                            {quizBusy ? "Checking…" : "Submit answer"}
                          </button>
                          <button className="button secondary" onClick={askMentorAboutQuestion}>
                            Ask AI Mentor about this question
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className={`roadmap-quiz-feedback ${quizResult.is_correct ? "correct" : "review"}`} role="status">
                          <b>{quizResult.is_correct ? "Nice work" : "A good concept to revisit"}</b>
                          <p>{quizResult.content}</p>
                          <span>Updated {conceptLabel(quizResult.concept_key)} score: {quizResult.new_score}%</span>
                        </div>
                        <div className="roadmap-quiz-actions">
                          <button className="button secondary" onClick={askMentorAboutQuestion}>
                            Discuss this with AI Mentor
                          </button>
                          <button className="button primary" onClick={() => void startQuiz()} disabled={quizBusy}>
                            Next question <FontAwesomeIcon icon={faArrowRight} />
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </section>

          <div className="roadmap-grid">
            <main className="roadmap-main">
              {concepts.length ? concepts.map((concept, index) => (
                <article className={`module-card ${concept.current_score !== null ? "expanded" : ""}`} key={concept.concept_key}>
                  <div className="module-timeline" aria-hidden="true"><span>{String(index + 1).padStart(2, "0")}</span></div>
                  <div className="module-content">
                    <div className="module-heading">
                      <div>
                        <h2>{conceptLabel(concept.concept_key)}</h2>
                        <p>{conceptStatus(concept.status)}</p>
                      </div>
                      <div className="module-meta">
                        <span className="mono">{concept.current_score === null ? "—" : `${concept.current_score}%`}</span>
                      </div>
                    </div>
                    {concept.current_score !== null && <div className="progress-track"><span style={{ width: `${Math.max(0, Math.min(concept.current_score, 100))}%` }} /></div>}
                  </div>
                </article>
              )) : <section className="card card-body">No learning concepts are available yet. Start the repository quiz to create your learning path.</section>}
            </main>
            <aside className="roadmap-rail">
              <section className="card">
                <div className="card-header"><h2 className="card-title">Continue learning</h2></div>
                <div className="card-body">
                  <p>Ask the mentor about a concept or quiz question, then return to review your progress.</p>
                  <button className="button primary full" onClick={() => navigate("/mentor")}>Open AI mentor <FontAwesomeIcon icon={faArrowRight} /></button>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
