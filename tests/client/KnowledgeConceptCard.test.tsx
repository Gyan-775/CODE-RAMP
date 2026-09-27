/**
 * Client tests: KnowledgeConceptCard component
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { KnowledgeConceptCard } from "../../client/src/components/KnowledgeConceptCard.js";
import type { KnowledgeConcept } from "../../client/src/types/index.js";

const BASE_CONCEPT: KnowledgeConcept = {
  id: 1,
  session_id: "sess-1",
  concept_key: "authentication",
  baseline_score: 50,
  current_score: 75,
  status: "understood",
  last_assessed_at: Date.now(),
};

describe("KnowledgeConceptCard", () => {
  it("renders the concept label", () => {
    render(<KnowledgeConceptCard concept={BASE_CONCEPT} />);
    expect(screen.getByText("Authentication")).toBeDefined();
  });

  it("renders the required badge for required concepts", () => {
    render(<KnowledgeConceptCard concept={BASE_CONCEPT} />);
    expect(screen.getByText("required")).toBeDefined();
  });

  it("does not render required badge for non-required concepts", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, concept_key: "deployment" };
    render(<KnowledgeConceptCard concept={concept} />);
    expect(screen.queryByText("required")).toBeNull();
  });

  it("shows 'Understood' label for score >= 80", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, current_score: 85, status: "understood" };
    render(<KnowledgeConceptCard concept={concept} />);
    expect(screen.getByText("Understood")).toBeDefined();
  });

  it("shows 'Partial' label for score 50–79", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, current_score: 60, status: "partial" };
    render(<KnowledgeConceptCard concept={concept} />);
    expect(screen.getByText("Partial")).toBeDefined();
  });

  it("shows 'Gap' label for score < 50", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, current_score: 30, status: "gap" };
    render(<KnowledgeConceptCard concept={concept} />);
    expect(screen.getByText("Gap")).toBeDefined();
  });

  it("shows 'Not yet assessed' for null score", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, current_score: null, status: "unknown" };
    render(<KnowledgeConceptCard concept={concept} />);
    expect(screen.getByText("Not assessed")).toBeDefined();
  });

  it("shows Practice button when score < 70 and onPractice provided", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, current_score: 40, status: "gap" };
    const mockPractice = vi.fn();
    render(<KnowledgeConceptCard concept={concept} onPractice={mockPractice} />);
    expect(screen.getByText("Practice")).toBeDefined();
  });

  it("calls onPractice with conceptKey when Practice is clicked", () => {
    const concept: KnowledgeConcept = { ...BASE_CONCEPT, current_score: 40, status: "gap" };
    const mockPractice = vi.fn();
    render(<KnowledgeConceptCard concept={concept} onPractice={mockPractice} />);
    fireEvent.click(screen.getByText("Practice"));
    expect(mockPractice).toHaveBeenCalledWith("authentication");
  });

  it("does not show Practice button when score >= 70", () => {
    render(<KnowledgeConceptCard concept={BASE_CONCEPT} onPractice={vi.fn()} />);
    expect(screen.queryByText("Practice")).toBeNull();
  });

  it("has data-testid for the card", () => {
    render(<KnowledgeConceptCard concept={BASE_CONCEPT} />);
    expect(screen.getByTestId("concept-card-authentication")).toBeDefined();
  });

  it("shows baseline score when showBaseline=true", () => {
    render(<KnowledgeConceptCard concept={BASE_CONCEPT} showBaseline />);
    expect(screen.getByText(/Baseline: 50/)).toBeDefined();
  });
});
