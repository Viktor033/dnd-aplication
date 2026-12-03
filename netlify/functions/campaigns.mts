import type { Config } from "@netlify/functions";
import { requireAuth } from "../lib/auth.ts";
import {
  db,
  mapCampaign,
  mapSession,
  type CampaignRow,
  type CampaignStatus,
  type SessionRow,
  type SessionStatus,
} from "../lib/db.ts";
import {
  errorResponse,
  handleError,
  HttpError,
  json,
  noContent,
  parseJson,
  parsePositiveInt,
} from "../lib/http.ts";

interface CampaignInput {
  name?: string;
  system?: string | null;
  setting?: string | null;
  status?: string | null;
  currentArc?: string | null;
  arcProgress?: number | null;
  playerCount?: number | null;
  dmNotes?: string | null;
}

interface SessionInput {
  title?: string;
  summary?: string | null;
  status?: string | null;
  durationMinutes?: number | null;
  combatCount?: number | null;
  enemiesDefeated?: number | null;
  npcCount?: number | null;
  tags?: string | null;
  playedAt?: string | null;
}

const AVENTURERO_CAMPAIGN_LIMIT = 2;
const VALID_CAMPAIGN_STATUSES: ReadonlySet<CampaignStatus> = new Set([
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
]);
const VALID_SESSION_STATUSES: ReadonlySet<SessionStatus> = new Set([
  "IN_PROGRESS",
  "COMPLETED",
]);

function clampProgress(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.trunc(n)));
}

function toNonNegInt(val: unknown, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.trunc(n));
}

function toNullableInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

async function findOwnedCampaign(
  id: number,
  userId: number,
): Promise<CampaignRow> {
  const [campaign] = await db.sql<CampaignRow>`
    SELECT
      c.*,
      (SELECT COUNT(*)::int FROM sessions s WHERE s.campaign_id = c.id) AS total_sessions
    FROM campaigns c
    WHERE c.id = ${id}
    LIMIT 1
  `;
  if (!campaign) {
    throw new HttpError(404, `Campaña con id ${id} no encontrada`);
  }
  if (campaign.owner_id !== userId) {
    throw new HttpError(
      403,
      "Acceso denegado: esta campaña no te pertenece",
    );
  }
  return campaign;
}

async function assertActiveCampaignLimit(
  userId: number,
  tier: string,
  message: string,
): Promise<void> {
  if (tier !== "AVENTURERO") return;
  const [countRow] = await db.sql<{ count: string }>`
    SELECT COUNT(*)::text AS count
    FROM campaigns
    WHERE owner_id = ${userId} AND status = 'ACTIVE'
  `;
  if (Number(countRow?.count ?? 0) >= AVENTURERO_CAMPAIGN_LIMIT) {
    throw new HttpError(403, message);
  }
}

export default async (req: Request) => {
  try {
    const user = await requireAuth(req);
    const url = new URL(req.url);
    const rest = url.pathname
      .replace(/^\/api\/campaigns\/?/, "")
      .replace(/\/+$/, "");
    const segments = rest ? rest.split("/") : [];

    // /api/campaigns
    if (segments.length === 0) {
      if (req.method === "GET") {
        const rows = await db.sql<CampaignRow>`
          SELECT
            c.*,
            (SELECT COUNT(*)::int FROM sessions s WHERE s.campaign_id = c.id) AS total_sessions
          FROM campaigns c
          WHERE c.owner_id = ${user.id}
          ORDER BY c.last_played_at DESC NULLS LAST, c.id DESC
        `;
        return json(rows.map(mapCampaign));
      }

      if (req.method === "POST") {
        const body = await parseJson<CampaignInput>(req);
        const name = body.name?.trim() ?? "";
        if (!name) {
          throw new HttpError(
            400,
            "name: El nombre de la campaña no puede estar vacío",
          );
        }

        const rawStatus = (body.status ?? "ACTIVE").toUpperCase();
        if (!VALID_CAMPAIGN_STATUSES.has(rawStatus as CampaignStatus)) {
          throw new HttpError(
            400,
            "Estado de campaña inválido. Usa: ACTIVE, PAUSED o COMPLETED",
          );
        }
        const status = rawStatus as CampaignStatus;

        if (status === "ACTIVE") {
          await assertActiveCampaignLimit(
            user.id,
            user.subscriptionTier,
            `Límite excedido: El plan Aventurero permite hasta ${AVENTURERO_CAMPAIGN_LIMIT} campañas activas. ¡Sube de nivel tu suscripción!`,
          );
        }

        const [created] = await db.sql<CampaignRow>`
          INSERT INTO campaigns (
            name, system, setting, status, current_arc, arc_progress,
            player_count, dm_notes, owner_id
          ) VALUES (
            ${name},
            ${body.system ?? null},
            ${body.setting ?? null},
            ${status},
            ${body.currentArc ?? null},
            ${clampProgress(body.arcProgress)},
            ${toNonNegInt(body.playerCount, 0)},
            ${body.dmNotes ?? null},
            ${user.id}
          )
          RETURNING *, 0 AS total_sessions
        `;

        return json(mapCampaign(created), 201);
      }

      return errorResponse(405, "Método no permitido");
    }

    // /api/campaigns/:id
    const campaignId = parsePositiveInt(segments[0], "ID de campaña");

    if (segments.length === 1) {
      if (req.method === "GET") {
        const campaign = await findOwnedCampaign(campaignId, user.id);
        return json(mapCampaign(campaign));
      }

      if (req.method === "PUT") {
        const existing = await findOwnedCampaign(campaignId, user.id);
        const body = await parseJson<CampaignInput>(req);
        const name = body.name?.trim() ?? "";
        if (!name) {
          throw new HttpError(
            400,
            "name: El nombre de la campaña no puede estar vacío",
          );
        }

        let status = existing.status;
        if (body.status) {
          const upper = body.status.toUpperCase();
          if (!VALID_CAMPAIGN_STATUSES.has(upper as CampaignStatus)) {
            throw new HttpError(400, "Estado de campaña inválido");
          }
          status = upper as CampaignStatus;
        }

        const [updated] = await db.sql<CampaignRow>`
          UPDATE campaigns
          SET
            name = ${name},
            system = ${body.system ?? null},
            setting = ${body.setting ?? null},
            current_arc = ${body.currentArc ?? null},
            arc_progress = ${clampProgress(body.arcProgress)},
            player_count = ${toNonNegInt(body.playerCount, 0)},
            dm_notes = ${body.dmNotes ?? null},
            status = ${status}
          WHERE id = ${campaignId} AND owner_id = ${user.id}
          RETURNING *
        `;

        const enriched = await findOwnedCampaign(updated.id, user.id);
        return json(mapCampaign(enriched));
      }

      if (req.method === "DELETE") {
        await findOwnedCampaign(campaignId, user.id);
        await db.sql`
          DELETE FROM campaigns WHERE id = ${campaignId} AND owner_id = ${user.id}
        `;
        return noContent();
      }

      return errorResponse(405, "Método no permitido");
    }

    // PATCH /api/campaigns/:id/status
    if (segments.length === 2 && segments[1] === "status") {
      if (req.method !== "PATCH") {
        return errorResponse(405, "Método no permitido");
      }
      const existing = await findOwnedCampaign(campaignId, user.id);
      const body = await parseJson<{ status?: string }>(req);
      const rawStatus = body.status?.trim().toUpperCase();
      if (
        !rawStatus ||
        !VALID_CAMPAIGN_STATUSES.has(rawStatus as CampaignStatus)
      ) {
        throw new HttpError(
          400,
          "Estado inválido. Usa: ACTIVE, PAUSED o COMPLETED",
        );
      }
      const newStatus = rawStatus as CampaignStatus;

      if (newStatus === "ACTIVE" && existing.status !== "ACTIVE") {
        await assertActiveCampaignLimit(
          user.id,
          user.subscriptionTier,
          `Límite excedido: El plan Aventurero permite hasta ${AVENTURERO_CAMPAIGN_LIMIT} campañas activas simultáneamente.`,
        );
      }

      await db.sql`
        UPDATE campaigns
        SET status = ${newStatus}
        WHERE id = ${campaignId} AND owner_id = ${user.id}
      `;
      const enriched = await findOwnedCampaign(campaignId, user.id);
      return json(mapCampaign(enriched));
    }

    // /api/campaigns/:id/sessions
    if (segments.length === 2 && segments[1] === "sessions") {
      await findOwnedCampaign(campaignId, user.id);

      if (req.method === "GET") {
        const rows = await db.sql<SessionRow>`
          SELECT * FROM sessions
          WHERE campaign_id = ${campaignId}
          ORDER BY session_number DESC
        `;
        return json(rows.map(mapSession));
      }

      if (req.method === "POST") {
        const body = await parseJson<SessionInput>(req);
        const title = body.title?.trim() ?? "";
        if (!title) {
          throw new HttpError(
            400,
            "title: El título de la sesión no puede estar vacío",
          );
        }

        const rawStatus = (body.status ?? "COMPLETED").toUpperCase();
        if (!VALID_SESSION_STATUSES.has(rawStatus as SessionStatus)) {
          throw new HttpError(
            400,
            "Estado de sesión inválido. Usa: IN_PROGRESS o COMPLETED",
          );
        }
        const status = rawStatus as SessionStatus;

        const [maxRow] = await db.sql<{ next_num: number }>`
          SELECT COALESCE(MAX(session_number), 0) + 1 AS next_num
          FROM sessions
          WHERE campaign_id = ${campaignId}
        `;
        const nextNumber = Number(maxRow?.next_num ?? 1);
        const playedAt = body.playedAt ? new Date(body.playedAt) : new Date();
        const playedAtIso = Number.isNaN(playedAt.getTime())
          ? new Date().toISOString()
          : playedAt.toISOString();

        const [saved] = await db.sql<SessionRow>`
          INSERT INTO sessions (
            session_number, title, summary, status, duration_minutes,
            combat_count, enemies_defeated, npc_count, tags, played_at, campaign_id
          ) VALUES (
            ${nextNumber},
            ${title},
            ${body.summary ?? null},
            ${status},
            ${toNullableInt(body.durationMinutes)},
            ${toNonNegInt(body.combatCount, 0)},
            ${toNonNegInt(body.enemiesDefeated, 0)},
            ${toNonNegInt(body.npcCount, 0)},
            ${body.tags ?? null},
            ${playedAtIso},
            ${campaignId}
          )
          RETURNING *
        `;

        await db.sql`
          UPDATE campaigns
          SET last_played_at = ${playedAtIso}
          WHERE id = ${campaignId}
        `;

        return json(mapSession(saved), 201);
      }

      return errorResponse(405, "Método no permitido");
    }

    // /api/campaigns/:id/sessions/:sessionId
    if (segments.length === 3 && segments[1] === "sessions") {
      await findOwnedCampaign(campaignId, user.id);
      const sessionId = parsePositiveInt(segments[2], "ID de sesión");

      const [existing] = await db.sql<SessionRow>`
        SELECT * FROM sessions WHERE id = ${sessionId} LIMIT 1
      `;
      if (!existing) {
        throw new HttpError(404, `Sesión con id ${sessionId} no encontrada`);
      }
      if (existing.campaign_id !== campaignId) {
        throw new HttpError(
          400,
          `La sesión ${sessionId} no pertenece a la campaña ${campaignId}`,
        );
      }

      if (req.method === "PUT") {
        const body = await parseJson<SessionInput>(req);
        const title = body.title?.trim() ?? "";
        if (!title) {
          throw new HttpError(
            400,
            "title: El título de la sesión no puede estar vacío",
          );
        }

        const rawStatus = (body.status ?? existing.status).toUpperCase();
        if (!VALID_SESSION_STATUSES.has(rawStatus as SessionStatus)) {
          throw new HttpError(400, "Estado de sesión inválido");
        }
        const status = rawStatus as SessionStatus;

        const playedAtIso = body.playedAt
          ? new Date(body.playedAt).toISOString()
          : existing.played_at instanceof Date
            ? existing.played_at.toISOString()
            : existing.played_at;

        const [updated] = await db.sql<SessionRow>`
          UPDATE sessions
          SET
            title = ${title},
            summary = ${body.summary ?? null},
            status = ${status},
            duration_minutes = ${toNullableInt(body.durationMinutes)},
            combat_count = ${toNonNegInt(body.combatCount, 0)},
            enemies_defeated = ${toNonNegInt(body.enemiesDefeated, 0)},
            npc_count = ${toNonNegInt(body.npcCount, 0)},
            tags = ${body.tags ?? null},
            played_at = ${playedAtIso}
          WHERE id = ${sessionId} AND campaign_id = ${campaignId}
          RETURNING *
        `;

        return json(mapSession(updated));
      }

      if (req.method === "DELETE") {
        await db.sql`
          DELETE FROM sessions
          WHERE id = ${sessionId} AND campaign_id = ${campaignId}
        `;
        return noContent();
      }

      return errorResponse(405, "Método no permitido");
    }

    return errorResponse(404, "Endpoint de campañas no encontrado");
  } catch (err) {
    return handleError(err);
  }
};

export const config: Config = {
  path: ["/api/campaigns", "/api/campaigns/*"],
};
