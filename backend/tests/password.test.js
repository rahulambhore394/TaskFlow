import {
  comparePassword,
  hashPassword,
} from "../src/utils/password.js";

describe("password utilities", () => {
  test("hashes passwords and verifies correct and incorrect values", async () => {
    const password = "correct horse battery staple";
    const passwordHash = await hashPassword(password);

    expect(passwordHash).not.toBe(password);
    expect(passwordHash).toMatch(/^\$2[aby]\$/);
    await expect(comparePassword(password, passwordHash)).resolves.toBe(true);
    await expect(
      comparePassword("incorrect password", passwordHash),
    ).resolves.toBe(false);
  }, 20_000);

  test("uses a unique salt for each hash of the same password", async () => {
    const password = "correct horse battery staple";

    const firstHash = await hashPassword(password);
    const secondHash = await hashPassword(password);

    expect(secondHash).not.toBe(firstHash);
    await expect(comparePassword(password, firstHash)).resolves.toBe(true);
    await expect(comparePassword(password, secondHash)).resolves.toBe(true);
  }, 20_000);

  test("preserves legitimate leading and trailing password spaces", async () => {
    const password = "  valid password  ";
    const passwordHash = await hashPassword(password);

    await expect(comparePassword(password, passwordHash)).resolves.toBe(true);
    await expect(
      comparePassword(password.trim(), passwordHash),
    ).resolves.toBe(false);
  }, 20_000);

  test.each(["", "   "])("rejects empty password input", async (password) => {
    await expect(hashPassword(password)).rejects.toThrow("must not be empty");
    await expect(
      comparePassword(password, "$2b$12$not-a-real-hash"),
    ).rejects.toThrow("must not be empty");
  });

  test("enforces the minimum length inside hashPassword", async () => {
    await expect(hashPassword("short")).rejects.toThrow(
      "at least 12 characters",
    );
  });

  test("rejects invalid types, missing hashes, and bcrypt-overlong passwords", async () => {
    await expect(hashPassword(null)).rejects.toThrow("must be a string");
    await expect(comparePassword("valid password", undefined)).rejects.toThrow(
      "Password hash must be a non-empty string",
    );
    await expect(hashPassword("é".repeat(37))).rejects.toThrow(
      "72 UTF-8 bytes",
    );
  });
});
