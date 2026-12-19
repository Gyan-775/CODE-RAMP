/**
 * Client tests: HomePage (RepoInput behaviour)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { analyzeRepo } from "../../client/src/api/client.js";
import { SessionProvider } from "../../client/src/context/SessionContext.js";
import { HomePage } from "../../client/src/pages/HomePage.js";

// Mock the API client
vi.mock("../../client/src/api/client.js", () => ({
  analyzeRepo: vi.fn().mockResolvedValue({
    repoId: "repo-id",
    sessionId: "session-id",
    repo: { owner: "expressjs", name: "express", description: "Express", language: "JavaScript", stars: 0, defaultBranch: "main", url: "https://github.com/expressjs/express" },
    overview: "Repository overview",
    architecture: { summary: "Architecture", layers: [], diagram: null },
    setup: { prerequisites: [], steps: [], notes: null },
    importantFiles: [],
    securityFindings: [],
    isDemo: false,
  }),
  analyzeDemo: vi.fn().mockResolvedValue({
    repoId: "demo-repo-id",
    sessionId: "demo-session-id",
    repo: { owner: "demo", name: "demo-app", description: "Demo", language: "TypeScript", stars: 0, defaultBranch: "main", url: "" },
    overview: "Demo overview",
    architecture: { summary: "Demo arch", layers: [], diagram: null },
    setup: { prerequisites: [], steps: [], notes: null },
    importantFiles: [],
    securityFindings: [],
    isDemo: true,
  }),
}));

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return { ...actual, useNavigate: () => mockNavigate };
});

function renderHomePage() {
  return render(
    <MemoryRouter>
      <SessionProvider>
        <HomePage />
      </SessionProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("HomePage — RepoInput", () => {
  it("renders the CodeRamp branding and tagline", () => {
    renderHomePage();
    expect(screen.getByText("CodeRamp")).toBeDefined();
    expect(screen.getByText(/Learn the codebase\. Prove you understand it\. Ship safely\./)).toBeDefined();
  });

  it("renders URL input and Analyze button", () => {
    renderHomePage();
    expect(screen.getByTestId("repo-url-input")).toBeDefined();
    expect(screen.getByTestId("analyze-button")).toBeDefined();
  });

  it("renders Demo button", () => {
    renderHomePage();
    expect(screen.getByTestId("demo-button")).toBeDefined();
  });

  it("does not seed a personal repository in the recent analyses list", () => {
    renderHomePage();

    expect(screen.getByText(/No repository analyses yet/i)).toBeDefined();
    expect(document.body.textContent).not.toMatch(/Gyan|universe-flix/i);
  });

  it("analyzes the selected sample repository instead of loading the bundled demo", async () => {
    renderHomePage();

    fireEvent.click(screen.getAllByRole("button", { name: "Use" })[0]);

    await waitFor(() => {
      expect(analyzeRepo).toHaveBeenCalledWith("https://github.com/expressjs/express");
    });
  });

  it("shows validation error for invalid URL", async () => {
    renderHomePage();
    const input = screen.getByTestId("repo-url-input");
    const button = screen.getByTestId("analyze-button");
    fireEvent.change(input, { target: { value: "not-a-github-url" } });
    fireEvent.click(button);
    await waitFor(() => {
      expect(screen.getByText(/valid public GitHub URL/i)).toBeDefined();
    });
  });

  it("Analyze button is disabled when input is empty", () => {
    renderHomePage();
    const button = screen.getByTestId("analyze-button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it("Analyze button is enabled when URL is entered", () => {
    renderHomePage();
    const input = screen.getByTestId("repo-url-input");
    const button = screen.getByTestId("analyze-button") as HTMLButtonElement;
    fireEvent.change(input, { target: { value: "https://github.com/owner/repo" } });
    expect(button.disabled).toBe(false);
  });

  it("navigates to /dashboard after successful demo analysis", async () => {
    renderHomePage();
    fireEvent.click(screen.getByTestId("demo-button"));
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
    });
  });
});
