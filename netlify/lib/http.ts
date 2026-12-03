const STATUS_REASONS: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  409: "Conflict",
  500: "Internal Server Error",
};

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export function errorResponse(status: number, message: string): Response {
  return Response.json(
    {
      timestamp: new Date().toISOString(),
      status,
      error: STATUS_REASONS[status] ?? "Error",
      message,
    },
    { status },
  );
}

export function handleError(err: unknown): Response {
  if (err instanceof HttpError) {
    return errorResponse(err.status, err.message);
  }
  const message =
    err instanceof Error ? err.message : "Error interno del servidor";
  console.error("[DM Engine API Error]", err);
  return errorResponse(500, `Error interno del servidor: ${message}`);
}

export async function parseJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, "El cuerpo de la petición debe ser JSON válido");
  }
}

export function parsePositiveInt(raw: string, label = "ID"): number {
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, `${label} inválido: ${raw}`);
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new HttpError(400, `${label} inválido: ${raw}`);
  }
  return value;
}
