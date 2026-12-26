import request from "supertest";
import app from "../src/app.js";
import mongoose from "mongoose";

describe("GET /api/v1/health", () => {
  test("returns a successful API health response", async () => {
    const response = await request(app).get("/api/v1/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual(
      expect.objectContaining({
        success: true,
        message: "TaskFlow API is running",
        timestamp: expect.any(String),
      }),
    );
  });

  test("returns the centralized not-found response", async () => {
    const response = await request(app).get("/api/v1/not-a-route");

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
  });

  test("returns 200 readiness while Mongoose is connected", async () => {
    mongoose.connection.readyState = 1;
    const response = await request(app).get("/api/v1/health/ready");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      status: "ready",
      database: "connected",
    });
  });

  test("returns 503 readiness while Mongoose is disconnected", async () => {
    mongoose.connection.readyState = 0;
    const response = await request(app).get("/api/v1/health/ready");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      success: false,
      status: "not_ready",
      database: "disconnected",
    });
  });
});
