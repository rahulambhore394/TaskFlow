import AuthSession from "../src/models/AuthSession.js";

describe("AuthSession model", () => {
  test("requires user, family, hashed refresh token, and expiry", async () => {
    const session = new AuthSession({});

    await expect(session.validate()).rejects.toMatchObject({
      errors: expect.objectContaining({
        userId: expect.anything(),
        familyId: expect.anything(),
        refreshTokenHash: expect.anything(),
        expiresAt: expect.anything(),
      }),
    });
  });

  test("declares token, revocation, family, and TTL indexes", () => {
    const indexes = AuthSession.schema.indexes();
    const tokenIndex = indexes.find(([keys]) =>
      Object.hasOwn(keys, "refreshTokenHash"),
    );
    const ttlIndex = indexes.find(([keys]) => Object.hasOwn(keys, "expiresAt"));

    expect(tokenIndex[1].unique).toBe(true);
    expect(ttlIndex[1].expireAfterSeconds).toBe(0);
    expect(
      indexes.some(([keys]) => Object.hasOwn(keys, "userId")),
    ).toBe(true);
    expect(
      indexes.some(([keys]) => Object.hasOwn(keys, "familyId")),
    ).toBe(true);
    expect(AuthSession.schema.path("refreshTokenHash").options.select).toBe(false);
    expect(
      AuthSession.schema.path("usedRefreshTokenHashes").options.select,
    ).toBe(false);
  });

  test("rejects storing a raw refresh token", async () => {
    const session = new AuthSession({
      userId: "64b000000000000000000001",
      familyId: "family",
      refreshTokenHash: "raw-refresh-token",
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(session.validate()).rejects.toHaveProperty(
      "errors.refreshTokenHash",
    );
  });

  test("rejects malformed used refresh-token hashes and defaults auth revision", async () => {
    const session = new AuthSession({
      userId: "64b000000000000000000001",
      familyId: "family",
      refreshTokenHash: "a".repeat(64),
      usedRefreshTokenHashes: ["not-a-sha256-hash"],
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(session.authRevision).toBe(0);
    await expect(session.validate()).rejects.toHaveProperty(
      "errors.usedRefreshTokenHashes",
    );
  });
});
