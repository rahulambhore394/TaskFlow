import {
  addProjectMemberSchema,
  createProjectSchema,
  listProjectsSchema,
  updateProjectMemberRoleSchema,
  updateProjectSchema,
} from "../src/modules/projects/project.validation.js";

describe("project validation", () => {
  test("normalizes creation fields and parses valid ISO dates", () => {
    const result = createProjectSchema.parse({
      name: "  Roadmap ",
      description: "  Delivery plan ",
      startDate: "2026-01-01",
      dueDate: "2026-01-02T12:00:00Z",
    });

    expect(result).toMatchObject({
      name: "Roadmap",
      description: "Delivery plan",
    });
    expect(result.startDate).toEqual(new Date("2026-01-01T00:00:00.000Z"));
    expect(result.dueDate).toEqual(new Date("2026-01-02T12:00:00.000Z"));
  });

  test("rejects unknown creation fields, malformed dates, and reversed ranges", () => {
    expect(
      createProjectSchema.safeParse({
        name: "Roadmap",
        owner: "64b000000000000000000011",
      }).success,
    ).toBe(false);
    expect(
      createProjectSchema.safeParse({
        name: "Roadmap",
        startDate: "2026-02-30",
      }).success,
    ).toBe(false);
    expect(
      createProjectSchema.safeParse({
        name: "Roadmap",
        startDate: "2026-02-10",
        dueDate: "2026-01-01",
      }).success,
    ).toBe(false);
  });

  test("allows only non-empty updates and rejects protected fields", () => {
    expect(updateProjectSchema.safeParse({ name: "Updated" }).success).toBe(
      true,
    );
    for (const input of [
      {},
      { workspace: "64b000000000000000000021" },
      { owner: "64b000000000000000000011" },
      { createdBy: "64b000000000000000000011" },
      { membershipMutationLock: "attacker-value" },
    ]) {
      expect(updateProjectSchema.safeParse(input).success).toBe(false);
    }
  });

  test("validates list filters, pagination bounds, sorting, and owner IDs", () => {
    expect(
      listProjectsSchema.parse({ page: "2", limit: "50", sortBy: "name" }),
    ).toMatchObject({
      page: 2,
      limit: 50,
      sortBy: "name",
      sortOrder: "desc",
    });
    expect(listProjectsSchema.parse({})).toMatchObject({
      page: 1,
      limit: 20,
      sortBy: "createdAt",
    });
    for (const input of [
      { page: "0" },
      { limit: "101" },
      { sortBy: "owner" },
      { owner: "$ne" },
      { status: "ON_HOLD" },
      { unexpected: "value" },
    ]) {
      expect(listProjectsSchema.safeParse(input).success).toBe(false);
    }
  });

  test("validates project member IDs and role allowlists", () => {
    expect(
      addProjectMemberSchema.parse({
        userId: "64b000000000000000000013",
      }),
    ).toMatchObject({ role: "PROJECT_MEMBER" });
    expect(
      addProjectMemberSchema.safeParse({
        userId: "$ne",
        role: "PROJECT_ADMIN",
      }).success,
    ).toBe(false);
    expect(
      updateProjectMemberRoleSchema.safeParse({
        role: "ADMIN",
      }).success,
    ).toBe(false);
  });
});
