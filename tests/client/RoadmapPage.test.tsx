import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MentorPage } from "../../client/src/pages/MentorPage.js";
import { RoadmapPage } from "../../client/src/pages/RoadmapPage.js";
import type { AnalyzeResponse, KnowledgeConcept, Session } from "../../client/src/types/index.js";

const mocks = vi.hoisted(() => ({
  useSessionContext: vi.fn(),
  getProgress: vi.fn(),
  generateCheckQuestion: vi.fn(),
  submitAnswer: vi.fn(),
  getMentorHistory: vi.fn(),
  sendMentorMessage: vi.fn(),
  clearMentorHistory: vi.fn(),
}));

vi.mock("../../client/src/context/SessionContext.js", () => ({
  useSessionContext: mocks.useSessionContext,
}));

vi.mock("../../client/src/api/client.js", () => ({
  getProgress: mocks.getProgress,
  generateCheckQuestion: mocks.generateCheckQuestion,
  submitAnswer: mocks.submitAnswer,
  getMentorHistory: mocks.getMentorHistory,
  sendMentorMessage: mocks.sendMentorMessage,
  clearMentorHistory: mocks.clearMentorHistory,
}));

const session: Session = {
  id: "session-1",
  repository_id: "repo-1",
  created_at: 1,
  updated_at: 1,
  mentor_state: "LEARN",
  overall_status: "LEARNING",
};

const analysis: AnalyzeResponse = {
  repoId: "repo-1",
  sessionId: session.id,
  repo: {
    owner: "acme",
    name: "sample-app",
    description: "A sample application",
    language: "TypeScript",
    stars: 0,
    defaultBranch: "main",
    url: "https://github.com/acme/sample-app",
  },
  overview: "A sample repository",
  architecture: { summary: "A web application", layers: [], diagram: null },
  setup: { prerequisites: [], steps: [], notes: null },
  importantFiles: [],
  securityFindings: [],
  isDemo: false,
};

const concepts: KnowledgeConcept[] = [
  {
    id: 1,
    session_id: session.id,
    concept_key: "repository_structure",
    baseline_score: null,
    current_score: null,
    status: "unknown",
    last_assessed_at: null,
  },
];

function renderRoadmap() {
  return render(
    <MemoryRouter initialEntries={["/roadmap"]}>
      <Routes>
        <Route path="/roadmap" element={<RoadmapPage />} />
        <Route path="/mentor" element={<MentorPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("RoadmapPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useSessionContext.mockReturnValue({ analysis, session });
    mocks.getProgress.mockResolvedValue({ concepts, overallScore: 0, weakest: concepts });
    mocks.generateCheckQuestion.mockResolvedValue({
      role: "assistant",
      content: "Where does this repository define its API routes?",
      question_id: 17,
      concept_key: "repository_structure",
      mentor_state: "CHECK",
    });
    mocks.submitAnswer.mockResolvedValue({
      role: "assistant",
      content: "The route files are mounted by the server entry point.",
      is_correct: true,
      new_score: 80,
      concept_key: "repository_structure",
      gap_id: null,
      mentor_state: "CHECK",
    });
    mocks.getMentorHistory.mockResolvedValue({ messages: [] });
  });

  it("renders concept labels and assessment status without the narrow timeline-column layout", async () => {
    renderRoadmap();

    expect(await screen.findByRole("heading", { name: "Repository Structure" })).toBeInTheDocument();
    expect(screen.getByText("Not assessed")).toBeInTheDocument();
  });

  it("assesses a repository quiz answer, refreshes progress, and hands the question to AI Mentor", async () => {
    renderRoadmap();

    fireEvent.click(await screen.findByRole("button", { name: "Start quiz" }));
    expect(await screen.findByText("Where does this repository define its API routes?")).toBeInTheDocument();
    expect(mocks.generateCheckQuestion).toHaveBeenCalledWith(session.id);

    fireEvent.change(screen.getByRole("textbox", { name: "Your answer" }), {
      target: { value: "The routes are registered by the server." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));

    expect(await screen.findByText("The route files are mounted by the server entry point.")).toBeInTheDocument();
    expect(mocks.submitAnswer).toHaveBeenCalledWith(session.id, 17, "The routes are registered by the server.");
    await waitFor(() => expect(mocks.getProgress).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: "Discuss this with AI Mentor" }));
    const mentorComposer = await screen.findByPlaceholderText("Ask anything or type @ to reference a file");
    expect((mentorComposer as HTMLTextAreaElement).value).toContain("Where does this repository define its API routes?");
    expect((mentorComposer as HTMLTextAreaElement).value).toContain("acme/sample-app");
  });
});
