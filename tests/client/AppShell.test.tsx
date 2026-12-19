import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShell } from "../../client/src/components/AppShell.js";
import { SessionProvider } from "../../client/src/context/SessionContext.js";
import { ThemeProvider } from "../../client/src/context/ThemeContext.js";
import type { AnalyzeResponse } from "../../client/src/types/index.js";

function renderShell(path: string) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <AppShell><div>Route content</div></AppShell>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

function makeAnalysis(): AnalyzeResponse {
  return {
    repoId: "repo-1",
    sessionId: "session-1",
    repo: {
      owner: "octocat",
      name: "hello-world",
      description: null,
      language: "TypeScript",
      stars: 1,
      defaultBranch: "main",
      url: "https://github.com/octocat/hello-world",
    },
    overview: "",
    architecture: { summary: "", layers: [], diagram: null },
    setup: { prerequisites: [], steps: [], notes: null },
    importantFiles: [],
    securityFindings: [],
    isDemo: false,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("AppShell repository defaults", () => {
  it("shows a neutral import state for a fresh visitor", () => {
    renderShell("/mentor");

    expect(screen.getAllByText("Workspace").length).toBeGreaterThan(0);
    expect(screen.getAllByText("No repository selected").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: "Import repository" }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Gyan|universe-flix/i);
    expect(screen.queryByText("Route content")).toBeNull();
  });

  it("uses the imported repository name instead of a default repository", () => {
    localStorage.setItem("cr_analysis", JSON.stringify(makeAnalysis()));

    renderShell("/dashboard");

    expect(screen.getAllByText("octocat/hello-world").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Gyan|universe-flix/i);
    expect(within(screen.getByRole("main")).getByText("Route content")).toBeDefined();
  });

  it("keeps the import screen neutral when an earlier repository is cached", () => {
    localStorage.setItem("cr_analysis", JSON.stringify(makeAnalysis()));

    renderShell("/");

    expect(screen.getAllByText("Workspace").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Import repository").length).toBeGreaterThan(0);
    expect(screen.queryByText("octocat/hello-world")).toBeNull();
    expect(screen.queryByText("Re-analyze")).toBeNull();
    expect(screen.queryByText("Share")).toBeNull();
  });
});
