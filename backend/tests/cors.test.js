import request from "supertest";
import { createApp } from "../src/app.js";

describe("CORS origin policy", () => {
  const allowedOrigin = "https://taskflow.example.com";
  const app = createApp(`${allowedOrigin}/`);

  test("allows the normalized configured origin", async () => {
    const response = await request(app)
      .get("/api/v1/health")
      .set("Origin", allowedOrigin);

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  test("does not grant CORS permission to a disallowed origin", async () => {
    const response = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://untrusted.example.net");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  test("handles an allowed preflight request", async () => {
    const response = await request(app)
      .options("/api/v1/health")
      .set("Origin", allowedOrigin)
      .set("Access-Control-Request-Method", "GET")
      .set("Access-Control-Request-Headers", "content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers["access-control-allow-methods"]).toContain("GET");
    expect(response.headers["access-control-allow-headers"]).toContain(
      "content-type",
    );
  });

  test("does not grant CORS permission to a disallowed preflight request", async () => {
    const response = await request(app)
      .options("/api/v1/health")
      .set("Origin", "https://untrusted.example.net")
      .set("Access-Control-Request-Method", "GET");

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
