import type { Config } from "@netlify/functions";
import { generateNarrative } from "../lib/ai.ts";
import { requireAuth } from "../lib/auth.ts";
import { errorResponse, handleError, json, parseJson } from "../lib/http.ts";

export default async (req: Request) => {
  try {
    const user = await requireAuth(req);
    const url = new URL(req.url);
    const action = url.pathname
      .replace(/^\/api\/campaign\/?/, "")
      .replace(/\/+$/, "");

    // GET /api/campaign/generate-room?context=...
    if (action === "generate-room") {
      if (req.method !== "GET") {
        return errorResponse(405, "Método no permitido");
      }
      const context =
        url.searchParams.get("context")?.trim() ||
        "una mazmorra oscura y misteriosa";
      const narrative = await generateNarrative(context, user);
      return json({ narrative, context });
    }

    // POST /api/campaign/generate-encounter
    if (action === "generate-encounter") {
      if (req.method !== "POST") {
        return errorResponse(405, "Método no permitido");
      }
      const body = await parseJson<{ party?: string; location?: string }>(req);
      const party = body.party?.trim() || "un grupo de aventureros";
      const location = body.location?.trim() || "una mazmorra";
      const prompt = `Genera un encuentro de combate para ${party} en ${location}. Describe el escenario, los enemigos y la atmósfera.`;
      const narrative = await generateNarrative(prompt, user);
      return json({ narrative });
    }

    // POST /api/campaign/generate-npc
    if (action === "generate-npc") {
      if (req.method !== "POST") {
        return errorResponse(405, "Método no permitido");
      }
      const body = await parseJson<{ role?: string; location?: string }>(req);
      const role = body.role?.trim() || "personaje misterioso";
      const location = body.location?.trim() || "una taberna";
      const prompt = `Crea un NPC de D&D con el rol de ${role} en ${location}. Incluye nombre, apariencia, personalidad y un secreto.`;
      const narrative = await generateNarrative(prompt, user);
      return json({ narrative });
    }

    return errorResponse(404, "Endpoint de narrativa IA no encontrado");
  } catch (err) {
    return handleError(err);
  }
};

export const config: Config = {
  path: "/api/campaign/*",
};
