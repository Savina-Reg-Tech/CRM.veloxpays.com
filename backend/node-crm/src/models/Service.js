import { query } from "../../config/db.js";

const COLS = `id, code, name, description, vendor, is_enabled, created_at`;

const Service = {
  findAll: async ({ includeDisabled = false } = {}) => {
    const where = includeDisabled ? "" : "WHERE is_enabled = TRUE";
    const { rows } = await query(
      `SELECT ${COLS}
         FROM services
         ${where}
         ORDER BY name ASC`
    );
    return rows;
  },

  findByCode: async (code) => {
    const { rows } = await query(
      `SELECT ${COLS} FROM services WHERE code = $1 LIMIT 1`,
      [code]
    );
    return rows[0] || null;
  },

  findByCodes: async (codes) => {
    if (!Array.isArray(codes) || codes.length === 0) return [];
    const { rows } = await query(
      `SELECT ${COLS} FROM services WHERE code = ANY($1::text[])`,
      [codes]
    );
    return rows;
  },

  create: async ({ code, name, description, vendor }) => {
    const { rows } = await query(
      `INSERT INTO services (code, name, description, vendor)
       VALUES ($1, $2, $3, $4)
       RETURNING ${COLS}`,
      [code, name, description, vendor]
    );
    return rows[0];
  },

  findById: async (id) => {
    const { rows } = await query(`SELECT ${COLS} FROM services WHERE id = $1 LIMIT 1`, [id]);
    return rows[0] || null;
  },

  updateById: async (id, { name, description, vendor, is_enabled }) => {
    const { rows } = await query(
      `UPDATE services
          SET name = $2, description = $3, vendor = $4, is_enabled = $5
        WHERE id = $1
        RETURNING ${COLS}`,
      [id, name, description, vendor, is_enabled]
    );
    return rows[0] || null;
  },
};

export default Service;
