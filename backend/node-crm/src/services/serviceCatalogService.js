import Service from "../models/Service.js";

export const SERVICE_ASSIGNMENT_SOURCES = ["manual", "veloxpays-sync"];

export const listServiceCatalog = async ({ includeDisabled = false } = {}) =>
  Service.findAll({ includeDisabled });

// Limits match the `services` table columns.
const CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,31}$/;

const cleanText = (value, label, max) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw { status: 400, message: `${label} must be text` };
  const text = value.trim();
  if (text.length > max) throw { status: 400, message: `${label} must be ${max} characters or fewer` };
  return text || null;
};

const cleanName = (value) => {
  const name = cleanText(value, "Name", 120);
  if (!name) throw { status: 400, message: "Name is required" };
  return name;
};

/** Adds a service to the catalog (switched on). The code is its permanent identifier. */
export const createCatalogService = async (body) => {
  const name = cleanName(body?.name);
  const code = String(body?.code ?? "").trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    throw {
      status: 400,
      message: "Code must be 2 to 32 characters: letters, numbers and underscores, starting with a letter",
    };
  }
  const fields = {
    code,
    name,
    description: cleanText(body.description, "Description", 500),
    vendor: cleanText(body.vendor, "Provider", 120),
  };
  try {
    return await Service.create(fields);
  } catch (err) {
    if (err.code === "23505") throw { status: 409, message: `A service with the code ${code} already exists` };
    throw err;
  }
};

/** Changes the fields that are sent; the rest stay as they are. The code can't be changed. */
export const updateCatalogService = async (id, body) => {
  const patch = body ?? {};
  const current = await Service.findById(id);
  if (!current) throw { status: 404, message: "Service not found" };
  if (patch.code !== undefined && patch.code !== current.code) {
    throw { status: 400, message: "A service's code can't be changed" };
  }
  if (patch.is_enabled !== undefined && typeof patch.is_enabled !== "boolean") {
    throw { status: 400, message: "is_enabled must be true or false" };
  }
  return Service.updateById(id, {
    name: patch.name === undefined ? current.name : cleanName(patch.name),
    description: patch.description === undefined ? current.description : cleanText(patch.description, "Description", 500),
    vendor: patch.vendor === undefined ? current.vendor : cleanText(patch.vendor, "Provider", 120),
    is_enabled: patch.is_enabled ?? current.is_enabled,
  });
};

/**
 * Validates an array of { code, status?, notes?, source? } and returns
 * normalized rows resolved against the live catalog.
 *
 * Throws { status, message } on any validation problem.
 */
export const resolveAndValidateAssignments = async (
  rawItems,
  { allowSyncSource = false } = {}
) => {
  if (rawItems === undefined || rawItems === null) return null; // means "do not touch"
  if (!Array.isArray(rawItems)) {
    throw { status: 400, message: "services must be an array" };
  }
  if (rawItems.length === 0) return [];

  const requestedCodes = [];
  for (const item of rawItems) {
    if (!item || typeof item !== "object") {
      throw { status: 400, message: "Each service entry must be an object" };
    }
    const code = String(item.code ?? "").trim().toUpperCase();
    if (!code) {
      throw { status: 400, message: "Each service entry requires a code" };
    }
    requestedCodes.push(code);
  }

  const dedupedCodes = [...new Set(requestedCodes)];
  const catalog = await Service.findByCodes(dedupedCodes);
  const catalogByCode = new Map(catalog.map((c) => [c.code, c]));

  const missing = dedupedCodes.filter((c) => !catalogByCode.has(c));
  if (missing.length > 0) {
    throw {
      status: 400,
      message: `Unknown service code(s): ${missing.join(", ")}`,
    };
  }

  const seen = new Set();
  const normalized = [];
  for (const item of rawItems) {
    const code = String(item.code).trim().toUpperCase();
    if (seen.has(code)) continue;
    seen.add(code);

    const cat = catalogByCode.get(code);
    if (!cat.is_enabled) {
      throw { status: 400, message: `Service '${code}' is disabled in the catalog` };
    }

    const status =
      item.status === undefined || item.status === null || item.status === ""
        ? "active"
        : String(item.status).trim().slice(0, 40);
    if (!status) {
      throw { status: 400, message: `status is required for service '${code}'` };
    }

    let source =
      item.source === undefined || item.source === null || item.source === ""
        ? "manual"
        : String(item.source).trim();
    if (!SERVICE_ASSIGNMENT_SOURCES.includes(source)) {
      throw {
        status: 400,
        message: `services[*].source must be one of: ${SERVICE_ASSIGNMENT_SOURCES.join(", ")}`,
      };
    }
    if (!allowSyncSource && source === "veloxpays-sync") {
      source = "manual";
    }

    const notes =
      item.notes === undefined || item.notes === null || item.notes === ""
        ? null
        : String(item.notes).trim().slice(0, 2000) || null;

    normalized.push({
      service_id: cat.id,
      code: cat.code,
      status,
      source,
      notes,
    });
  }

  return normalized;
};
