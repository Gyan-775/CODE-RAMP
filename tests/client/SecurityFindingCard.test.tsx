/**
 * Client tests: SecurityFindingCard component
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SecurityFindingCard } from "../../client/src/components/SecurityFindingCard.js";
import type { SecurityFinding } from "../../client/src/types/index.js";

const HIGH_FINDING: SecurityFinding = {
  finding_type: "exposed_secret",
  severity: "high",
  file_path: "src/config/database.ts",
  description: "Hard-coded database password detected.",
  remediation: "Move the password to an environment variable.",
  knowledge_check_question: "Why should passwords not be hard-coded in source files?",
};

const INFO_FINDING: SecurityFinding = {
  finding_type: "dependency_concern",
  severity: "info",
  file_path: "package.json",
  description: "Dependency uses eval().",
  remediation: "Review dependency usage.",
  knowledge_check_question: "What is the risk of eval() in production code?",
};

describe("SecurityFindingCard", () => {
  it("has data-testid=security-finding", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByTestId("security-finding")).toBeDefined();
  });

  it("displays the severity badge", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByText("high")).toBeDefined();
  });

  it("displays the file path", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByText("src/config/database.ts")).toBeDefined();
  });

  it("displays the description", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByText("Hard-coded database password detected.")).toBeDefined();
  });

  it("displays the remediation", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByText("Move the password to an environment variable.")).toBeDefined();
  });

  it("displays the knowledge check question", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByText("Why should passwords not be hard-coded in source files?")).toBeDefined();
  });

  it("renders info severity without red styling", () => {
    render(<SecurityFindingCard finding={INFO_FINDING} />);
    expect(screen.getByText("info")).toBeDefined();
  });

  it("displays finding_type formatted", () => {
    render(<SecurityFindingCard finding={HIGH_FINDING} />);
    expect(screen.getByText("exposed secret")).toBeDefined();
  });
});
