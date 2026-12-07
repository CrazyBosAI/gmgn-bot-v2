import { buildPaperSnapshot } from "../src/sim/paper-snapshot.js";

type ResLike = {
  statusCode?: number;
  setHeader(name: string, value: string): void;
  status?(code: number): ResLike;
  json?(body: unknown): void;
  end(body?: string): void;
};

/**
 * Vercel serverless handler — computes a deterministic paper snapshot per request.
 * No secrets, no background loop, no disk reads outside the bundled module graph.
 */
export default async function handler(
  _req: { method?: string },
  res: ResLike,
): Promise<void> {
  try {
    const state = await buildPaperSnapshot(Date.now());
    const body = JSON.stringify(state);
    if (typeof res.status === "function" && typeof res.json === "function") {
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json(state);
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(body);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const body = JSON.stringify({
      error: "paper simulation failed",
      message,
      simulationLabel: "paper simulation",
    });
    if (typeof res.status === "function" && typeof res.json === "function") {
      res.status(500).json(JSON.parse(body));
      return;
    }
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(body);
  }
}
