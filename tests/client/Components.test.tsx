/**
 * Client tests: LoadingSpinner and ErrorBanner
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LoadingSpinner } from "../../client/src/components/LoadingSpinner.js";
import { ErrorBanner } from "../../client/src/components/ErrorBanner.js";

describe("LoadingSpinner", () => {
  it("has data-testid=loading-spinner", () => {
    render(<LoadingSpinner />);
    expect(screen.getByTestId("loading-spinner")).toBeDefined();
  });

  it("shows default label", () => {
    render(<LoadingSpinner />);
    expect(screen.getByText("Loading...")).toBeDefined();
  });

  it("shows custom label", () => {
    render(<LoadingSpinner label="Analyzing repository…" />);
    expect(screen.getByText("Analyzing repository…")).toBeDefined();
  });
});

describe("ErrorBanner", () => {
  it("has data-testid=error-banner", () => {
    render(<ErrorBanner message="Something went wrong" />);
    expect(screen.getByTestId("error-banner")).toBeDefined();
  });

  it("displays the error message", () => {
    render(<ErrorBanner message="Repository not found" />);
    expect(screen.getByText("Repository not found")).toBeDefined();
  });

  it("shows Retry button when onRetry is provided", () => {
    const mockRetry = vi.fn();
    render(<ErrorBanner message="Failed" onRetry={mockRetry} />);
    expect(screen.getByText("Retry")).toBeDefined();
  });

  it("calls onRetry when Retry is clicked", () => {
    const mockRetry = vi.fn();
    render(<ErrorBanner message="Failed" onRetry={mockRetry} />);
    fireEvent.click(screen.getByText("Retry"));
    expect(mockRetry).toHaveBeenCalledOnce();
  });

  it("does not render Retry when onRetry is not provided", () => {
    render(<ErrorBanner message="Error" />);
    expect(screen.queryByText("Retry")).toBeNull();
  });
});
