const SECRET_KEYS = [
  "GMGN_API_KEY",
  "GMGN_PRIVATE_KEY",
  "apiKey",
  "api_key",
  "privateKey",
  "private_key",
  "X-APIKEY",
  "X-Signature",
];

const SECRET_PATTERN =
  /(GMGN_API_KEY|GMGN_PRIVATE_KEY|api[_-]?key|private[_-]?key)\s*[:=]\s*["']?[^\s"',}]+/gi;

/** Strip secret-looking values from strings before logging. */
export function redact(input: string): string {
  let out = input.replace(SECRET_PATTERN, "$1=[REDACTED]");
  for (const key of SECRET_KEYS) {
    const val = process.env[key];
    if (val && val.length >= 8) {
      out = out.split(val).join("[REDACTED]");
    }
  }
  return out;
}

/** Safe shallow clone for structured logs — never includes secret env values. */
export function safeMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SECRET_KEYS.some((s) => k.toLowerCase().includes(s.toLowerCase().replace(/_/g, "")))) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string") {
      out[k] = redact(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
