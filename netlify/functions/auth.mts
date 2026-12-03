import type { Config } from "@netlify/functions";
import { generateToken, hashPassword, verifyPassword } from "../lib/auth.ts";
import { db, type SubscriptionTier, type UserRow } from "../lib/db.ts";
import {
  errorResponse,
  handleError,
  HttpError,
  json,
  parseJson,
} from "../lib/http.ts";

const VALID_TIERS: ReadonlySet<SubscriptionTier> = new Set([
  "AVENTURERO",
  "DUNGEON_MASTER",
  "LEYENDA",
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async (req: Request) => {
  try {
    const url = new URL(req.url);
    const action = url.pathname
      .replace(/^\/api\/auth\/?/, "")
      .replace(/\/+$/, "");

    if (req.method !== "POST") {
      return errorResponse(405, "Método no permitido");
    }

    if (action === "register") {
      const body = await parseJson<{ email?: string; password?: string }>(req);
      const email = body.email?.trim() ?? "";
      const password = body.password ?? "";

      if (!email || !password.trim()) {
        throw new HttpError(400, "El email y la contraseña son requeridos");
      }
      if (!EMAIL_REGEX.test(email)) {
        throw new HttpError(400, "El formato del email es inválido");
      }

      const existing = await db.sql<{ id: number }>`
        SELECT id FROM users WHERE email = ${email} LIMIT 1
      `;
      if (existing.length > 0) {
        throw new HttpError(400, "El email ya está registrado");
      }

      const passwordHash = await hashPassword(password);
      await db.sql`
        INSERT INTO users (email, password, role, subscription_tier)
        VALUES (${email}, ${passwordHash}, 'ROLE_USER', 'AVENTURERO')
      `;

      return json({ message: "Usuario registrado exitosamente" }, 201);
    }

    if (action === "login") {
      const body = await parseJson<{ email?: string; password?: string }>(req);
      const email = body.email?.trim() ?? "";
      const password = body.password ?? "";

      if (!email || !password) {
        throw new HttpError(400, "El email y la contraseña son requeridos");
      }

      const [user] = await db.sql<UserRow>`
        SELECT id, email, password, role, subscription_tier
        FROM users
        WHERE email = ${email}
        LIMIT 1
      `;

      if (!user || !(await verifyPassword(password, user.password))) {
        throw new HttpError(401, "Credenciales inválidas");
      }

      const token = await generateToken(
        user.email,
        user.role,
        user.subscription_tier,
      );

      return json({
        token,
        email: user.email,
        tier: user.subscription_tier,
      });
    }

    if (action === "upgrade-simulation") {
      const body = await parseJson<{ email?: string; tier?: string }>(req);
      const email = body.email?.trim() ?? "";
      const tierRaw = body.tier?.trim().toUpperCase() ?? "";

      if (!email || !tierRaw) {
        throw new HttpError(400, "Email y tier destino son requeridos");
      }
      if (!VALID_TIERS.has(tierRaw as SubscriptionTier)) {
        throw new HttpError(
          400,
          "Tier inválido. Usa: DUNGEON_MASTER o LEYENDA",
        );
      }

      const newTier = tierRaw as SubscriptionTier;
      const [updated] = await db.sql<UserRow>`
        UPDATE users
        SET subscription_tier = ${newTier}
        WHERE email = ${email}
        RETURNING id, email, password, role, subscription_tier
      `;

      if (!updated) {
        throw new HttpError(404, "Usuario no encontrado");
      }

      const token = await generateToken(
        updated.email,
        updated.role,
        updated.subscription_tier,
      );

      return json({
        token,
        email: updated.email,
        tier: updated.subscription_tier,
        message: `¡Felicidades! Has ascendido al plan ${newTier}`,
      });
    }

    return errorResponse(404, "Endpoint de autenticación no encontrado");
  } catch (err) {
    return handleError(err);
  }
};

export const config: Config = {
  path: "/api/auth/*",
};
