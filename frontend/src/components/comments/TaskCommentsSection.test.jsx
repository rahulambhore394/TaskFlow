import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";
import TaskCommentsSection from "./TaskCommentsSection.jsx";
import { ApiError } from "../../utils/errors.js";

const mockCommentService = {
  listComments: vi.fn(),
  createComment: vi.fn(),
  updateComment: vi.fn(),
  deleteComment: vi.fn(),
};

vi.mock("../../services/comment.service.js", () => ({
  listComments: (...args) => mockCommentService.listComments(...args),
  createComment: (...args) => mockCommentService.createComment(...args),
  updateComment: (...args) => mockCommentService.updateComment(...args),
  deleteComment: (...args) => mockCommentService.deleteComment(...args),
}));

const author = { id: "u1", name: "Author User", email: "author@example.com" };
const other = { id: "u2", name: "Other User", email: "other@example.com" };

const sampleComments = [
  {
    id: "c1",
    author,
    content: "First comment",
    editedAt: null,
    createdAt: "2026-12-26T08:00:00.000Z",
  },
  {
    id: "c2",
    author: other,
    content: "Second comment",
    editedAt: "2026-12-26T08:30:00.000Z",
    createdAt: "2026-12-26T08:15:00.000Z",
  },
];

function renderComments(props = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  const view = render(
    <QueryClientProvider client={queryClient}>
      <TaskCommentsSection
        workspaceId="ws1"
        projectId="p1"
        taskId="t1"
        currentUserId={author.id}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { ...view, invalidateSpy };
}

describe("TaskCommentsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCommentService.listComments.mockResolvedValue({
      comments: sampleComments,
      pagination: { page: 1, limit: 50, total: 2, totalPages: 1 },
    });
  });

  test("renders chronological comments, validates whitespace, posts comment, and invalidates queries", async () => {
    mockCommentService.createComment.mockResolvedValue({
      id: "c3",
      author,
      content: "New note",
      createdAt: "2026-12-26T09:00:00.000Z",
    });

    const { invalidateSpy } = renderComments();

    expect(await screen.findByText("First comment")).toBeInTheDocument();
    expect(screen.getByText("Second comment")).toBeInTheDocument();
    expect(screen.getByText("Edited")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Add a comment"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Post comment/i }));
    expect(await screen.findByText("Comment content is required.")).toBeInTheDocument();
    expect(mockCommentService.createComment).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Add a comment"), {
      target: { value: "New note" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Post comment/i }));
    await waitFor(() => {
      expect(mockCommentService.createComment).toHaveBeenCalledWith(
        "ws1",
        "p1",
        "t1",
        "New note",
      );
    });
    expect(invalidateSpy).toHaveBeenCalled();
  });

  test("enforces author/moderator permissions and supports edit and delete with confirmation", async () => {
    mockCommentService.updateComment.mockResolvedValue({
      ...sampleComments[0],
      content: "Updated first comment",
    });
    mockCommentService.deleteComment.mockResolvedValue({ success: true });

    const { unmount } = renderComments({ canModerate: false });
    await screen.findByText("First comment");

    // Only own comment (1) shows Edit/Delete buttons for non-moderator
    expect(screen.getAllByRole("button", { name: "Edit comment" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Delete comment" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Edit comment" }));
    fireEvent.change(screen.getByLabelText("Edit comment content"), {
      target: { value: "Updated first comment" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mockCommentService.updateComment).toHaveBeenCalledWith(
        "ws1",
        "p1",
        "t1",
        "c1",
        "Updated first comment",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Delete comment",
      }),
    );
    await waitFor(() => {
      expect(mockCommentService.deleteComment).toHaveBeenCalledWith(
        "ws1",
        "p1",
        "t1",
        "c1",
      );
    });
    unmount();

    mockCommentService.listComments.mockRejectedValueOnce(
      new ApiError("Comments unavailable.", { status: 500 }),
    );
    renderComments({ readOnly: true });
    expect(await screen.findByText("Comments unavailable.")).toBeInTheDocument();
  });
});
