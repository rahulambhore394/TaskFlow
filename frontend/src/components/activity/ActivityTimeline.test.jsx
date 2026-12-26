import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, test, vi } from "vitest";
import ActivityTimeline from "./ActivityTimeline.jsx";
import { ApiError } from "../../utils/errors.js";

describe("ActivityTimeline", () => {
  test("renders known and unknown actions safely without exposing sensitive metadata", () => {
    const activities = [
      {
        id: "a1",
        actor: { name: "Sam" },
        action: "TASK_STATUS_CHANGED",
        entityType: "TASK",
        projectId: "p1",
        taskId: "t1",
        metadata: {
          oldStatus: "TODO",
          newStatus: "COMPLETED",
          passwordHash: "MUST_NOT_SHOW",
          commentContent: "MUST_NOT_SHOW",
        },
        createdAt: "2026-12-26T08:00:00.000Z",
      },
      {
        id: "a2",
        actor: { name: "Alex" },
        action: "FUTURE_CUSTOM_ACTION",
        entityType: "WORKSPACE",
        projectId: null,
        taskId: null,
        metadata: {},
        createdAt: "2026-12-26T08:05:00.000Z",
      },
    ];

    const onPageChange = vi.fn();
    render(
      <MemoryRouter>
        <ActivityTimeline
          activities={activities}
          workspaceId="ws1"
          pagination={{ page: 1, totalPages: 2, total: 25 }}
          onPageChange={onPageChange}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/changed task status/i)).toBeInTheDocument();
    expect(screen.getByText(/TODO → COMPLETED/)).toBeInTheDocument();
    expect(screen.getByText(/future custom action/i)).toBeInTheDocument();
    expect(screen.queryByText(/MUST_NOT_SHOW/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  test("renders empty and error states", () => {
    const { unmount } = render(
      <MemoryRouter>
        <ActivityTimeline activities={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <ActivityTimeline
          activities={[]}
          isError
          error={new ApiError("Activity error.", { status: 500 })}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Activity error.")).toBeInTheDocument();
  });
});
