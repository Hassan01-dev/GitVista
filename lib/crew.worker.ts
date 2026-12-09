// Parses and reduces the contributor-stats payload off the main thread.
import { reduceCrew } from "./crew.ts";

self.onmessage = (e: MessageEvent<ArrayBuffer>) => {
  try {
    const raw = JSON.parse(new TextDecoder().decode(e.data));
    self.postMessage({ ok: reduceCrew(raw) });
  } catch (err) {
    self.postMessage({ error: String((err as Error)?.message ?? err) });
  }
};
