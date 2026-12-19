import { env, runInDurableObject, runDurableObjectAlarm, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { stopPoller } from "../src/pollers.js";
import { latestBoards, boardStops, BOARD_FRESH } from "../src/latest-boards.js";
import arrivalsOk from "./fixtures/arrivals-ok.json";
import worker from "../src/index.js";

afterEach(() => vi.restoreAllMocks());
beforeEach(async () => { await env.KV.put("emt:token", "test-token"); });

let address = 0;
/** Each request from its own address unless told otherwise, so the rate
 *  limit only bites in the test about it. */
async function get(path, ip = `203.0.113.${++address % 250}`) {
  const ctx = createExecutionContext();
  const response = await worker.fetch(new Request(`https://worker.test${path}`, { headers: { "cf-connecting-ip": ip } }), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

/** A stop with one watcher, polled once against the recorded board. */
async function pollTracked(stop) {
  const poller = stopPoller(env, stop);
  await poller.subscribe(stop, `user-${stop}`, null);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (String(url).includes("/arrives/")) return Response.json(arrivalsOk);
    return Response.json({ active: false });
  });
  await runDurableObjectAlarm(poller);
  vi.restoreAllMocks();
}

describe("GET /boards", () => {
  it("serves what the stop poller last fetched, trimmed, without calling EMT", async () => {
    await pollTracked("41001");
    const upstream = vi.spyOn(globalThis, "fetch");
    const response = await get("/boards?stops=41001,41002");
    expect(response.status).toBe(200);
    const { boards } = await response.json();
    expect(boards["41002"]).toBeNull(); // nobody tracks it: nothing, not a fetch
    const board = boards["41001"];
    expect(board.arrivals[0]).toEqual({ line: "27", destination: "PLAZA CASTILLA", seconds: 145, metres: 610 });
    expect(board.fetchedAt).toBeGreaterThan(0);
    // No vehicle ids or positions leave through a public route.
    expect(JSON.stringify(board)).not.toMatch(/vehicleId|coordinates/);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("drops a board too old for its countdowns to mean anything", async () => {
    await latestBoards(env).put("41003", { arrivals: [{ line: "5", seconds: 60 }], fetchedAt: Date.now() - BOARD_FRESH - 1000 });
    const { boards } = await (await get("/boards?stops=41003")).json();
    expect(boards["41003"]).toBeNull();
  });

  it("rejects anything but one to four stop numbers", async () => {
    for (const query of ["", "?stops=", "?stops=abc", "?stops=1,2,3,4,5", "?stops=123456", "?stops=../x"]) {
      expect((await get(`/boards${query}`)).status).toBe(400);
    }
    expect(boardStops("28, 1547,28")).toEqual(["28", "1547"]);
  });

  it("never wakes a stop poller for a stop asked about", async () => {
    await get("/boards?stops=41004");
    const subscribers = await runInDurableObject(stopPoller(env, "41004"), (instance) => instance.subscribers());
    expect(subscribers).toEqual([]);
    const alarm = await runInDurableObject(stopPoller(env, "41004"), (_, ctx) => ctx.storage.getAlarm());
    expect(alarm).toBeNull();
  });

  it("refuses an address the rate limiter turned away, keyed on that address", async () => {
    // The test runtime predates [[ratelimits]]; the real limiter is configured
    // in wrangler.toml. This checks the route honours its answer.
    const keys = [];
    const limiter = { limit: async ({ key }) => { keys.push(key); return { success: key !== "198.51.100.7" }; } };
    const ask = async (ip) => {
      const ctx = createExecutionContext();
      const response = await worker.fetch(new Request("https://worker.test/boards?stops=41005", { headers: { "cf-connecting-ip": ip } }), { ...env, BOARDS_LIMIT: limiter }, ctx);
      await waitOnExecutionContext(ctx);
      return response;
    };
    const refused = await ask("198.51.100.7");
    expect(refused.status).toBe(429);
    expect((await refused.json()).error).toBe("rate_limited");
    expect((await ask("198.51.100.8")).status).toBe(200);
    expect(keys).toEqual(["198.51.100.7", "198.51.100.8"]);
  });
});
