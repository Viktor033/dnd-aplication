import Anthropic from "@anthropic-ai/sdk";
import type { AuthUser } from "./auth.ts";
import { HttpError } from "./http.ts";

const SYSTEM_PROMPT = `Eres un Dungeon Master experto de Dungeons & Dragons 5e.
Tu rol es generar narrativas inmersivas, descripciones de escenas, encuentros y personajes.
Responde siempre en español, con un tono épico y dramático.
Sé conciso pero evocador. Máximo 3 párrafos por respuesta.`;

const MOCK_NARRATIVES = [
  "Entráis en una cripta húmeda. Las antorchas parpadean y las sombras danzan en las paredes de piedra. Un olor a muerte antigua llena el aire.",
  "El bosque se cierra a vuestro alrededor. Entre los árboles retorcidos, unos ojos brillan en la oscuridad. Algo os observa.",
  "La taberna está llena de susurros. El tabernero os mira con recelo mientras limpia un vaso que nunca parece quedar limpio.",
  "Ante vosotros se alza una torre en ruinas. Relámpagos iluminan brevemente una silueta en la ventana más alta.",
  "El río fluye negro como la tinta. En la orilla opuesta, una figura encapuchada os hace señas para que os acerquéis.",
];

export async function generateNarrative(
  prompt: string,
  user: AuthUser,
): Promise<string> {
  const provider = (
    Netlify.env.get("DMENGINE_AI_PROVIDER") ?? "mock"
  ).toLowerCase();

  if (provider === "anthropic") {
    if (user.subscriptionTier === "AVENTURERO") {
      throw new HttpError(
        403,
        "El plan Aventurero no incluye acceso a la IA real de Claude. ¡Sube de nivel tu plan!",
      );
    }

    // Sin argumentos: usa automáticamente ANTHROPIC_API_KEY y ANTHROPIC_BASE_URL
    // (inyectadas por Netlify AI Gateway o configuradas en variables de entorno).
    const anthropic = new Anthropic();
    const model =
      Netlify.env.get("ANTHROPIC_MODEL") ?? "claude-sonnet-4-20250514";

    const response = await anthropic.messages.create({
      model,
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt }],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    return textBlock && textBlock.type === "text"
      ? textBlock.text
      : "El Oráculo Arcano permaneció en silencio...";
  }

  const base =
    MOCK_NARRATIVES[Math.floor(Math.random() * MOCK_NARRATIVES.length)];
  return `[MODO DEMO] ${base} | Contexto: "${prompt}"`;
}
