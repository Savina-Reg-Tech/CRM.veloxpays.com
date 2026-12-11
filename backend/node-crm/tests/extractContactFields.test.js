import { describe, it, expect, vi } from "vitest";

// submissionService imports models/mailer that need a DB; extractContactFields is pure.
vi.mock("../src/models/Form.js", () => ({ default: {} }));
vi.mock("../src/models/FormSubmission.js", () => ({ default: {} }));
vi.mock("../src/models/Lead.js", () => ({ default: {} }));
vi.mock("../src/models/WebhookDelivery.js", () => ({ default: {} }));
vi.mock("../src/services/emailService.js", () => ({ sendSubmissionNotification: vi.fn(), sendAutoResponder: vi.fn() }));
vi.mock("../src/services/webhookService.js", () => ({ sendWebhook: vi.fn() }));

const { extractContactFields } = await import("../src/services/submissionService.js");

const form = (fields) => ({ form_json: { fields } });
const text = (id, label) => ({ id, label, type: "text" });

describe("extractContactFields — customer name", () => {
  it("picks the customer's full name, not an Airport Name field that comes first (reported bug)", () => {
    const f = form([text("airport", "Airport Name"), text("full", "Full Name"), { id: "em", label: "Email", type: "email" }]);
    const out = extractContactFields(f, {
      airport: "Hazrat Shahjalal International Airport",
      full: "Rahim Uddin",
      em: "Rahim@Example.com",
    });
    expect(out).toEqual({ name: "Rahim Uddin", email: "rahim@example.com", phone: null });
  });

  it("prefers a plain Name field over Company Name", () => {
    const f = form([text("co", "Company Name"), text("n", "Name")]);
    expect(extractContactFields(f, { co: "Acme Ltd", n: "Jane Doe" }).name).toBe("Jane Doe");
  });

  it("joins First Name + Last Name", () => {
    const f = form([text("ln", "Last Name"), text("fn", "First Name")]);
    expect(extractContactFields(f, { fn: "Jane", ln: "Doe" }).name).toBe("Jane Doe");
  });

  it("uses First Name alone when there is no last name", () => {
    const f = form([text("fn", "First name:")]);
    expect(extractContactFields(f, { fn: "Jane" }).name).toBe("Jane");
  });

  it("returns null when the only name-like field is Airport Name", () => {
    const f = form([text("airport", "Airport Name")]);
    expect(extractContactFields(f, { airport: "Hazrat Shahjalal International Airport" }).name).toBeNull();
  });

  it("still reads a plain Name field", () => {
    const f = form([text("n", "Name")]);
    expect(extractContactFields(f, { n: "  Jane Doe  " }).name).toBe("Jane Doe");
  });

  it("falls back to another person-name label but skips thing-name labels", () => {
    const f = form([text("h", "Hotel name"), text("p", "Name of lead traveller")]);
    expect(extractContactFields(f, { h: "Hilton", p: "Jane Doe" }).name).toBe("Jane Doe");
  });

  it("reads values keyed by the snake_case label too", () => {
    const f = form([text("x1", "Airport Name"), text("x2", "Passenger Name")]);
    expect(extractContactFields(f, { airport_name: "DAC", passenger_name: "Jane Doe" }).name).toBe("Jane Doe");
  });
});
