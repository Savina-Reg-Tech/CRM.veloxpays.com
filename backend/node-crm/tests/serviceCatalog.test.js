import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import jwt from "jsonwebtoken";
import { sessionVersion } from "../src/utils/generateToken.js";

// Services page: admins add / edit / switch off catalog services. Postgres is stubbed.

const mockQuery = vi.fn();
const clientQuery = vi.fn();
vi.mock("../config/db.js", () => ({
  query: (...a) => mockQuery(...a),
  getClient: async () => ({ query: clientQuery, release: vi.fn() }),
  default: {},
}));
const upstream = vi.fn();
vi.mock("axios", () => ({ default: (...a) => upstream(...a) }));

const SECRET = "test-secret-do-not-use-in-prod";
const HASH = "hash-1";
let app;
let request;
let CustomerService;

beforeAll(async () => {
  process.env.JWT_SECRET = SECRET;
  process.env.NODE_ENV = "test";
  app = (await import("../src/app.js")).default;
  request = (await import("supertest")).default;
  CustomerService = (await import("../src/models/CustomerService.js")).default;
});

const ESIM = { id: 4, code: "ESIM", name: "eSIM", description: "Data packs", vendor: "Velox", is_enabled: true };

function db(role, { insertError, existing = ESIM } = {}) {
  mockQuery.mockImplementation(async (sql, params) => {
    if (/INSERT INTO services/.test(sql)) {
      if (insertError) throw insertError;
      const [code, name, description, vendor] = params;
      return { rows: [{ id: 9, code, name, description, vendor, is_enabled: true }] };
    }
    if (/UPDATE services/.test(sql)) {
      const [id, name, description, vendor, is_enabled] = params;
      return { rows: [{ id: Number(id), code: ESIM.code, name, description, vendor, is_enabled }] };
    }
    if (/FROM services/.test(sql)) return { rows: existing ? [existing] : [] };
    return { rows: [{ id: 7, email: "sam@example.com", role, is_active: true, account_status: "active", password: HASH }] };
  });
}

const call = (method, path, body) => {
  const token = jwt.sign({ id: 7, sv: sessionVersion(HASH) }, SECRET, { algorithm: "HS256", expiresIn: "1h" });
  return request(app)[method](path).set("Authorization", `Bearer ${token}`).send(body);
};
const writes = () => mockQuery.mock.calls.filter(([sql]) => /(INSERT INTO|UPDATE) services/.test(sql));

beforeEach(() => {
  mockQuery.mockReset();
  clientQuery.mockReset().mockResolvedValue({ rows: [] });
  upstream.mockReset();
});

describe("POST /api/services", () => {
  it.each(["super_admin", "admin"])("%s can add a service", async (role) => {
    db(role);
    const res = await call("post", "/api/services", { code: "car_hire", name: "  Car hire ", description: "", vendor: "Velox" });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ code: "CAR_HIRE", name: "Car hire", description: null, vendor: "Velox", is_enabled: true });
  });

  it.each(["employee", "agent", "affiliate", "support"])("%s cannot add or change a service", async (role) => {
    db(role);
    expect((await call("post", "/api/services", { code: "CAR", name: "Car" })).status).toBe(403);
    expect((await call("patch", "/api/services/4", { is_enabled: false })).status).toBe(403);
    expect(writes()).toHaveLength(0);
  });

  it.each([
    [{ code: "CAR" }, /Name is required/],
    [{ name: "Car" }, /Code must be/],
    [{ name: "Car", code: "1 CAR!" }, /Code must be/],
    [{ name: "x".repeat(121), code: "CAR" }, /120 characters/],
  ])("refuses %j", async (body, message) => {
    db("admin");
    const res = await call("post", "/api/services", body);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
    expect(writes()).toHaveLength(0);
  });

  it("says so when the code is taken", async () => {
    db("admin", { insertError: Object.assign(new Error("dup"), { code: "23505" }) });
    const res = await call("post", "/api/services", { code: "ESIM", name: "eSIM" });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("A service with the code ESIM already exists");
  });
});

describe("PATCH /api/services/:id", () => {
  it("switches a service off and leaves its other details alone", async () => {
    db("admin");
    const res = await call("patch", "/api/services/4", { is_enabled: false });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ ...ESIM, is_enabled: false });
  });

  it("refuses a new code or a non-boolean switch, and 404s an unknown service", async () => {
    db("admin");
    expect((await call("patch", "/api/services/4", { code: "OTHER" })).status).toBe(400);
    expect((await call("patch", "/api/services/4", { is_enabled: "no" })).status).toBe(400);
    db("admin", { existing: null });
    expect((await call("patch", "/api/services/99", { name: "X" })).status).toBe(404);
    expect(writes()).toHaveLength(0);
  });
});

describe("saving a customer", () => {
  it("only removes services that are still switched on", async () => {
    await CustomerService.syncForCustomer(1, []);
    const [sql, params] = clientQuery.mock.calls.find(([q]) => /DELETE FROM customer_services/.test(q));
    expect(sql).toMatch(/AND s\.is_enabled/);
    expect(params).toEqual([1, []]);
  });
});

describe("lounge catalogue proxy", () => {
  it.each(["/lounge/admin/catalogue", "/lounge/admin/catalogue/facets", "/lounge/admin/catalogue/export.csv"])(
    "support cannot reach %s",
    async (path) => {
      db("support");
      expect((await call("get", `/api/vv-admin${path}`)).status).toBe(403);
      expect(upstream).not.toHaveBeenCalled();
    }
  );
});
