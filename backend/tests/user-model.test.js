import { hashPassword } from "../src/utils/password.js";
import User from "../src/models/User.js";

describe("User model", () => {
  let passwordHash;

  beforeAll(
    async () => {
      passwordHash = await hashPassword("strong test password");
    },
    20_000,
  );

  test("validates a user without requiring a database connection", async () => {
    const user = new User({
      name: "Avery Morgan",
      email: "avery@example.com",
      passwordHash,
    });

    await expect(user.validate()).resolves.toBeUndefined();
    expect(user.status).toBe("ACTIVE");
    expect(user.authRevision).toBe(0);
    expect(User.schema.path("authRevision").options.select).toBe(false);
    expect(User.schema.options.timestamps).toBe(true);
    expect(User.schema.path("createdAt").instance).toBe("Date");
    expect(User.schema.path("updatedAt").instance).toBe("Date");
  });

  test.each(["name", "email", "passwordHash"])(
    "requires %s",
    async (field) => {
      const values = {
        name: "Avery Morgan",
        email: "avery@example.com",
        passwordHash,
      };
      delete values[field];

      const user = new User(values);
      await expect(user.validate()).rejects.toHaveProperty(
        `errors.${field}`,
      );
    },
  );

  test("rejects an invalid email format", async () => {
    const user = new User({
      name: "Avery Morgan",
      email: "not-an-email",
      passwordHash,
    });

    await expect(user.validate()).rejects.toHaveProperty("errors.email");
  });

  test("trims names and normalizes email to lowercase", async () => {
    const user = new User({
      name: "  Avery Morgan  ",
      email: "  Avery.Morgan@Example.COM  ",
      passwordHash,
    });

    await user.validate();
    expect(user.name).toBe("Avery Morgan");
    expect(user.email).toBe("avery.morgan@example.com");
  });

  test("rejects empty names and non-bcrypt password values", async () => {
    const emptyName = new User({
      name: "   ",
      email: "avery@example.com",
      passwordHash,
    });
    const plaintextPassword = new User({
      name: "Avery",
      email: "avery@example.com",
      passwordHash: "plaintext-password",
    });

    await expect(emptyName.validate()).rejects.toHaveProperty("errors.name");
    await expect(plaintextPassword.validate()).rejects.toHaveProperty(
      "errors.passwordHash",
    );
  });

  test("restricts account status to the schema enum", async () => {
    const user = new User({
      name: "Avery",
      email: "avery@example.com",
      passwordHash,
      status: "ADMIN",
    });

    await expect(user.validate()).rejects.toHaveProperty("errors.status");
    expect(User.schema.path("passwordHash").options.select).toBe(false);
  });

  test("declares one unique index for normalized email", () => {
    const emailIndexes = User.schema
      .indexes()
      .filter(([keys]) => Object.hasOwn(keys, "email"));

    expect(emailIndexes).toHaveLength(1);
    expect(emailIndexes[0]).toEqual([
      { email: 1 },
      expect.objectContaining({ unique: true }),
    ]);
  });
});
