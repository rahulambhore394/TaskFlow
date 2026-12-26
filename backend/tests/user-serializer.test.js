import { hashPassword } from "../src/utils/password.js";
import User from "../src/models/User.js";
import { serializeUser } from "../src/modules/users/user.serializer.js";

describe("user serialization", () => {
  test("includes public fields and excludes hashes from Mongoose documents", async () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const updatedAt = new Date("2026-01-02T00:00:00.000Z");
    const user = new User({
      _id: "507f1f77bcf86cd799439011",
      name: "Avery Morgan",
      email: "avery@example.com",
      passwordHash: await hashPassword("strong test password"),
      status: "ACTIVE",
      authRevision: 7,
      createdAt,
      updatedAt,
      internalToken: "private",
    }, 20_000);

    expect(serializeUser(user)).toEqual({
      id: "507f1f77bcf86cd799439011",
      name: "Avery Morgan",
      email: "avery@example.com",
      status: "ACTIVE",
      createdAt,
      updatedAt,
    });
  });

  test("whitelists public fields from plain objects", () => {
    expect(
      serializeUser({
        id: "user-123",
        name: "Avery",
        email: "avery@example.com",
        status: "ACTIVE",
        createdAt: "created",
        updatedAt: "updated",
        password: "plaintext",
        passwordHash: "hash",
        authRevision: 7,
        resetToken: "token",
        __v: 4,
      }),
    ).toEqual({
      id: "user-123",
      name: "Avery",
      email: "avery@example.com",
      status: "ACTIVE",
      createdAt: "created",
      updatedAt: "updated",
    });
  });

  test("handles null and missing values safely", () => {
    expect(serializeUser(null)).toBeNull();
    expect(serializeUser(undefined)).toBeNull();
    expect(serializeUser({})).toEqual({
      id: undefined,
      name: undefined,
      email: undefined,
      status: undefined,
      createdAt: undefined,
      updatedAt: undefined,
    });
  });
});
