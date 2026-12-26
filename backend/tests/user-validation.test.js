import {
  createUserSchema,
  updateUserProfileSchema,
} from "../src/modules/users/user.validation.js";

describe("user validation schemas", () => {
  test("accepts creation data and normalizes name and email", () => {
    expect(
      createUserSchema.parse({
        name: "  Avery Morgan ",
        email: " AVERY@EXAMPLE.COM ",
        password: "a sufficiently strong password",
      }),
    ).toEqual({
      name: "Avery Morgan",
      email: "avery@example.com",
      password: "a sufficiently strong password",
    });
  });

  test("rejects whitespace-only passwords without trimming valid password spaces", () => {
    expect(
      createUserSchema.safeParse({
        name: "Avery",
        email: "avery@example.com",
        password: "            ",
      }).success,
    ).toBe(false);
    expect(
      createUserSchema.parse({
        name: "Avery",
        email: "avery@example.com",
        password: "  valid password  ",
      }).password,
    ).toBe("  valid password  ");
  });

  test.each([
    [{ email: "avery@example.com", password: "a sufficiently strong password" }],
    [{ name: "Avery", password: "a sufficiently strong password" }],
    [{ name: "Avery", email: "invalid", password: "a sufficiently strong password" }],
    [{ name: "Avery", email: "avery@example.com", password: "short" }],
    [{
      name: "Avery",
      email: "avery@example.com",
      password: "a sufficiently strong password",
      status: "ADMIN",
    }],
  ])("rejects invalid or unexpected creation fields", (input) => {
    expect(createUserSchema.safeParse(input).success).toBe(false);
  });

  test("accepts a name-only profile update and rejects empty updates", () => {
    expect(updateUserProfileSchema.parse({ name: "  Avery  " })).toEqual({
      name: "Avery",
    });
    expect(updateUserProfileSchema.safeParse({}).success).toBe(false);
  });

  test.each([
    { email: "new@example.com" },
    { passwordHash: "attacker-controlled" },
    { status: "DISABLED" },
  ])("rejects profile changes to unsupported or protected fields", (input) => {
    expect(updateUserProfileSchema.safeParse(input).success).toBe(false);
  });
});
