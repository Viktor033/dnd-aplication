import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { db, type SubscriptionTier, type UserRow } from "./db.ts";
import { HttpError } from "./http.ts";

export interface AuthUser {
  id: number;
  email: string;
  role: string;
  subscriptionTier: SubscriptionTier;
}

const TOKEN_EXPIRATION = "24h";
const SALT_ROUNDS = 10;

function getJwtSecretBytes(): Uint8Array {
  const secret = Netlify.env.get("JWT_SECRET");
  if (secret && secret.length >= 32) {
    return new TextEncoder().encode(secret);
  }

  const isLocalDev =
    Netlify.env.get("NETLIFY_DEV") === "true" ||
    Netlify.env.get("CONTEXT") === "dev";

  if (isLocalDev) {
    const devKey = secret || "dm-engine-local-dev-only-jwt-secret-key";
    return new TextEncoder().encode(devKey);
  }

  throw new HttpError(
    500,
    "JWT_SECRET no está configurada (mínimo 32 caracteres). Definila en Netlify UI o con `netlify env:set JWT_SECRET ... --secret`.",
  );
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, SALT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function generateToken(
  email: string,
  role: string,
  tier: SubscriptionTier,
): Promise<string> {
  return new SignJWT({ role, tier })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(email)
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRATION)
    .sign(getJwtSecretBytes());
}

export async function requireAuth(req: Request): Promise<AuthUser> {
  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    throw new HttpError(401, "Acceso denegado: token JWT requerido");
  }

  const token = header.slice(7).trim();
  if (!token) {
    throw new HttpError(401, "Acceso denegado: token JWT vacío");
  }

  let email: string | undefined;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes());
    email = payload.sub;
  } catch {
    throw new HttpError(401, "Token inválido o expirado");
  }

  if (!email) {
    throw new HttpError(401, "Token sin sujeto válido");
  }

  const [user] = await db.sql<UserRow>`
    SELECT id, email, password, role, subscription_tier
    FROM users
    WHERE email = ${email}
    LIMIT 1
  `;

  if (!user) {
    throw new HttpError(401, "Usuario no encontrado");
  }

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    subscriptionTier: user.subscription_tier,
  };
}
