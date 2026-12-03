import type { Config } from "@netlify/functions";
import { requireAuth } from "../lib/auth.ts";
import { db, mapCharacter, type CharacterRow } from "../lib/db.ts";
import {
  errorResponse,
  handleError,
  HttpError,
  json,
  noContent,
  parseJson,
  parsePositiveInt,
} from "../lib/http.ts";

interface CharacterInput {
  name?: string;
  type?: string | null;
  race?: string | null;
  gender?: string | null;
  charClass?: string | null;
  background?: string | null;
  alignment?: string | null;
  status?: string | null;
  level?: number | null;
  maxHp?: number | null;
  currentHp?: number | null;
  hp?: number | null;
  isDead?: boolean | null;
  str?: number | null;
  dex?: number | null;
  con?: number | null;
  intel?: number | null;
  wis?: number | null;
  cha?: number | null;
  description?: string | null;
}

const AVENTURERO_CHARACTER_LIMIT = 5;

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

async function findOwnedCharacter(
  id: number,
  userId: number,
): Promise<CharacterRow> {
  const [character] = await db.sql<CharacterRow>`
    SELECT * FROM characters WHERE id = ${id} LIMIT 1
  `;
  if (!character) {
    throw new HttpError(404, `Personaje con id ${id} no encontrado`);
  }
  if (character.user_id !== userId) {
    throw new HttpError(
      403,
      "Acceso denegado: No tienes permisos para ver este personaje",
    );
  }
  return character;
}

export default async (req: Request) => {
  try {
    const user = await requireAuth(req);
    const url = new URL(req.url);
    const rest = url.pathname
      .replace(/^\/api\/characters\/?/, "")
      .replace(/\/+$/, "");
    const segments = rest ? rest.split("/") : [];

    // /api/characters
    if (segments.length === 0) {
      if (req.method === "GET") {
        const type = url.searchParams.get("type");
        const rows = type
          ? await db.sql<CharacterRow>`
              SELECT * FROM characters
              WHERE user_id = ${user.id} AND type = ${type}
              ORDER BY id ASC
            `
          : await db.sql<CharacterRow>`
              SELECT * FROM characters
              WHERE user_id = ${user.id}
              ORDER BY id ASC
            `;
        return json(rows.map(mapCharacter));
      }

      if (req.method === "POST") {
        const body = await parseJson<CharacterInput>(req);
        const name = body.name?.trim() ?? "";
        if (!name) {
          throw new HttpError(400, "name: El nombre no puede estar vacío");
        }

        const level = toNullableInt(body.level) ?? 1;
        if (level < 1) {
          throw new HttpError(400, "level: El nivel mínimo es 1");
        }

        if (user.subscriptionTier === "AVENTURERO") {
          const [countRow] = await db.sql<{ count: string }>`
            SELECT COUNT(*)::text AS count
            FROM characters
            WHERE user_id = ${user.id} AND is_dead = FALSE
          `;
          if (Number(countRow?.count ?? 0) >= AVENTURERO_CHARACTER_LIMIT) {
            throw new HttpError(
              403,
              "Límite excedido: El plan Aventurero solo permite hasta 5 personajes activos.",
            );
          }
        }

        const hp = toNullableInt(body.hp);
        const maxHp = toNullableInt(body.maxHp) ?? hp;
        const currentHp = toNullableInt(body.currentHp) ?? hp;
        const isDead = body.isDead ?? false;

        const [created] = await db.sql<CharacterRow>`
          INSERT INTO characters (
            name, type, race, gender, char_class, background, alignment, status,
            level, max_hp, current_hp, hp, is_dead,
            str, dex, con, intel, wis, cha, description, user_id
          ) VALUES (
            ${name},
            ${body.type ?? null},
            ${body.race ?? null},
            ${body.gender ?? null},
            ${body.charClass ?? null},
            ${body.background ?? null},
            ${body.alignment ?? null},
            ${body.status ?? null},
            ${level},
            ${maxHp},
            ${currentHp},
            ${hp},
            ${isDead},
            ${toNullableInt(body.str)},
            ${toNullableInt(body.dex)},
            ${toNullableInt(body.con)},
            ${toNullableInt(body.intel)},
            ${toNullableInt(body.wis)},
            ${toNullableInt(body.cha)},
            ${body.description ?? null},
            ${user.id}
          )
          RETURNING *
        `;

        return json(mapCharacter(created), 201);
      }

      return errorResponse(405, "Método no permitido");
    }

    // DELETE /api/characters/purge-dead
    if (segments.length === 1 && segments[0] === "purge-dead") {
      if (req.method !== "DELETE") {
        return errorResponse(405, "Método no permitido");
      }
      const deleted = await db.sql<{ id: number }>`
        DELETE FROM characters
        WHERE user_id = ${user.id} AND is_dead = TRUE
        RETURNING id
      `;
      const count = deleted.length;
      return json({
        deleted: count,
        message: `${count} personajes purgados`,
      });
    }

    // /api/characters/:id
    const id = parsePositiveInt(segments[0], "ID de personaje");

    if (segments.length === 1) {
      if (req.method === "GET") {
        const character = await findOwnedCharacter(id, user.id);
        return json(mapCharacter(character));
      }

      if (req.method === "PUT") {
        const existing = await findOwnedCharacter(id, user.id);
        const body = await parseJson<CharacterInput>(req);
        const name = body.name?.trim() ?? "";
        if (!name) {
          throw new HttpError(400, "name: El nombre no puede estar vacío");
        }

        const level = toNullableInt(body.level) ?? existing.level ?? 1;
        if (level < 1) {
          throw new HttpError(400, "level: El nivel mínimo es 1");
        }

        const hp = toNullableInt(body.hp);
        const maxHp =
          toNullableInt(body.maxHp) ?? existing.max_hp ?? hp;
        const currentHp =
          toNullableInt(body.currentHp) ?? existing.current_hp ?? hp;

        const [updated] = await db.sql<CharacterRow>`
          UPDATE characters
          SET
            name = ${name},
            type = ${body.type ?? null},
            race = ${body.race ?? null},
            gender = ${body.gender ?? null},
            char_class = ${body.charClass ?? null},
            background = ${body.background ?? null},
            alignment = ${body.alignment ?? null},
            status = ${body.status ?? null},
            level = ${level},
            hp = ${hp},
            max_hp = ${maxHp},
            current_hp = ${currentHp},
            str = ${toNullableInt(body.str)},
            dex = ${toNullableInt(body.dex)},
            con = ${toNullableInt(body.con)},
            intel = ${toNullableInt(body.intel)},
            wis = ${toNullableInt(body.wis)},
            cha = ${toNullableInt(body.cha)},
            description = ${body.description ?? null}
          WHERE id = ${id} AND user_id = ${user.id}
          RETURNING *
        `;

        return json(mapCharacter(updated));
      }

      if (req.method === "DELETE") {
        await findOwnedCharacter(id, user.id);
        await db.sql`
          DELETE FROM characters WHERE id = ${id} AND user_id = ${user.id}
        `;
        return noContent();
      }

      return errorResponse(405, "Método no permitido");
    }

    // PATCH /api/characters/:id/toggle-death
    if (segments.length === 2 && segments[1] === "toggle-death") {
      if (req.method !== "PATCH") {
        return errorResponse(405, "Método no permitido");
      }
      const existing = await findOwnedCharacter(id, user.id);
      const nextDead = !existing.is_dead;
      const nextHp = nextDead ? 0 : 1;

      const [updated] = await db.sql<CharacterRow>`
        UPDATE characters
        SET is_dead = ${nextDead}, current_hp = ${nextHp}
        WHERE id = ${id} AND user_id = ${user.id}
        RETURNING *
      `;
      return json(mapCharacter(updated));
    }

    // PATCH /api/characters/:id/hp
    if (segments.length === 2 && segments[1] === "hp") {
      if (req.method !== "PATCH") {
        return errorResponse(405, "Método no permitido");
      }
      const existing = await findOwnedCharacter(id, user.id);
      const body = await parseJson<{ delta?: number }>(req);
      const delta = toNullableInt(body.delta) ?? 0;

      const current = existing.current_hp ?? existing.hp ?? 0;
      const rawNext = current + delta;
      const maxCap = existing.max_hp ?? existing.hp;
      const clamped = Math.max(
        0,
        maxCap !== null && maxCap !== undefined
          ? Math.min(rawNext, maxCap)
          : rawNext,
      );
      const nextDead = clamped === 0 ? true : existing.is_dead;

      const [updated] = await db.sql<CharacterRow>`
        UPDATE characters
        SET current_hp = ${clamped}, is_dead = ${nextDead}
        WHERE id = ${id} AND user_id = ${user.id}
        RETURNING *
      `;
      return json(mapCharacter(updated));
    }

    return errorResponse(404, "Endpoint de personajes no encontrado");
  } catch (err) {
    return handleError(err);
  }
};

export const config: Config = {
  path: ["/api/characters", "/api/characters/*"],
};
