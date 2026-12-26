import {
  createInvitationSchema,
  createWorkspaceSchema,
  invitationTokenSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
  workspaceIdSchema,
} from "../src/modules/workspaces/workspace.validation.js";

describe("workspace request validation", () => {
  test("trims workspace input and rejects unknown/protected fields", () => {
    expect(
      createWorkspaceSchema.parse({
        name: "  Design Team ",
        description: "  Product design ",
      }),
    ).toEqual({ name: "Design Team", description: "Product design" });
    expect(
      createWorkspaceSchema.safeParse({
        name: "Design Team",
        owner: "64b000000000000000000011",
      }).success,
    ).toBe(false);
    expect(createWorkspaceSchema.safeParse({ name: " " }).success).toBe(false);
  });

  test("requires non-empty workspace updates and a known role", () => {
    expect(updateWorkspaceSchema.safeParse({}).success).toBe(false);
    expect(updateWorkspaceSchema.safeParse({ slug: "new-slug" }).success).toBe(
      false,
    );
    expect(updateMemberRoleSchema.safeParse({ role: "ADMIN" }).success).toBe(
      true,
    );
    expect(updateMemberRoleSchema.safeParse({ role: "OWNER" }).success).toBe(
      false,
    );
  });

  test("normalizes invitation email and validates IDs and token shape", () => {
    expect(
      createInvitationSchema.parse({
        email: "  PERSON@EXAMPLE.COM ",
        role: "MEMBER",
      }).email,
    ).toBe("person@example.com");
    expect(
      createInvitationSchema.safeParse({
        email: "bad-email",
        role: "MEMBER",
      }).success,
    ).toBe(false);
    expect(workspaceIdSchema.safeParse("64b000000000000000000011").success).toBe(
      true,
    );
    expect(workspaceIdSchema.safeParse({ $ne: null }).success).toBe(false);
    expect(invitationTokenSchema.safeParse("t".repeat(43)).success).toBe(true);
    expect(invitationTokenSchema.safeParse("short").success).toBe(false);
  });
});
