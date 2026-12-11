import { describe, it, expect } from "vitest";
import { labelledSubmissionRows } from "../src/services/emailService.js";

const show = (v) => (Array.isArray(v) ? v.join(", ") : String(v ?? ""));

// Mirrors the Meet & Greet staff email from 11 Dec 2026, which listed raw ids (field_6iPw5SfS…).
const form = {
  form_json: {
    fields: [
      { id: "field_6iPw5SfS", label: "Country", type: "dropdown" },
      { id: "field_zFtIBBJW", label: "Arrival details", type: "section" },
      { id: "field_0Rqymvos", label: "Service Type", type: "radio" },
      { id: "field_vkydH6mz", label: "Airport Name", type: "text" },
      { id: "field_fFMD8KbB", label: "Package", type: "radio" },
      { id: "field_DktId1Ux", label: "Flight Number", type: "text" },
      { id: "field_YPqriUH_", label: "Passengers", type: "number" },
    ],
  },
};

describe("labelledSubmissionRows (staff notification email)", () => {
  it("shows field labels instead of field ids, in form order, without blank answers", () => {
    const rows = labelledSubmissionRows(
      form,
      {
        field_YPqriUH_: 2,
        field_6iPw5SfS: "Bangladesh",
        field_DktId1Ux: "",
        field_0Rqymvos: "Arrival",
        field_vkydH6mz: "Hazrat Shahjalal International Airport",
      },
      show,
    );
    expect(rows).toEqual([
      ["Country", "Bangladesh"],
      ["Service Type", "Arrival"],
      ["Airport Name", "Hazrat Shahjalal International Airport"],
      ["Passengers", "2"],
    ]);
  });

  it("matches values stored under the snake_case label key", () => {
    expect(labelledSubmissionRows(form, { airport_name: "DAC" }, show)).toEqual([["Airport Name", "DAC"]]);
  });

  it("keeps keys that match no field, under their raw key, at the end", () => {
    expect(labelledSubmissionRows(form, { utm_source: "google", field_6iPw5SfS: "BD" }, show)).toEqual([
      ["Country", "BD"],
      ["utm_source", "google"],
    ]);
  });

  it("works for a form with no field list", () => {
    expect(labelledSubmissionRows({}, { a: "1", b: [] }, show)).toEqual([["a", "1"]]);
  });
});
