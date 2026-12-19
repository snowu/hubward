import { DurableObject } from "cloudflare:workers";
import { EmtError } from "./errors.js";

/* The last board each stop poller fetched, readable without signing in.
 *
 * A home-screen widget cannot hold a sign-in, and with EMT_ACCOUNT = "required"
 * a guest gets no fresh arrivals. The stop pollers already fetch every tracked
 * stop every two minutes with their watchers' own accounts; this keeps a copy
 * of each answer so `GET /boards` can hand it out.
 *
 * Reading never calls EMT and never touches a stop poller: it reads one object,
 * and an id nobody tracks is just a missing row. Hammering the route can cost
 * Worker requests, never anyone's EMT quota. What it does reveal is which stops
 * somebody is tracking right now (not who): bus times are public, and that is
 * the whole of it.
 */

/** A board older than this is not served: its countdowns mean nothing now. */
export const BOARD_FRESH = 10 * 60_000;
/** Rows untouched this long are deleted on the next write. */
const BOARD_KEEP = 86_400_000;
/** Buses per stop kept: a widget shows two or three. */
const BOARD_BUSES = 6;
export const MAX_BOARD_STOPS = 4;

export const latestBoards = (env) => env.BOARDS?.get(env.BOARDS.idFromName("madrid"));

export class LatestBoards extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS boards (stop TEXT PRIMARY KEY, at INTEGER NOT NULL, value TEXT NOT NULL)");
  }

  /** Keep only what a widget shows: no vehicle ids, no positions. */
  put(stopId, board) {
    const arrivals = (board.arrivals ?? []).slice(0, BOARD_BUSES).map((a) => ({
      line: a.line, destination: a.destination ?? null, seconds: a.seconds, metres: a.metres ?? null,
    }));
    const at = Number(board.fetchedAt) || Date.now();
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO boards VALUES (?, ?, ?)", String(stopId), at, JSON.stringify(arrivals));
    this.ctx.storage.sql.exec("DELETE FROM boards WHERE at < ?", at - BOARD_KEEP);
  }

  read(stopIds, now = Date.now()) {
    const boards = {};
    for (const id of stopIds) {
      const row = this.ctx.storage.sql.exec("SELECT at, value FROM boards WHERE stop = ?", id).toArray()[0];
      boards[id] = row && now - row.at < BOARD_FRESH ? { arrivals: JSON.parse(row.value), fetchedAt: row.at } : null;
    }
    return boards;
  }
}

/** `?stops=1547,28`: one to four EMT stop numbers, deduplicated and sorted so
 *  every order shares one cache key. */
export function boardStops(value) {
  const ids = [...new Set(String(value ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!ids.length || ids.length > MAX_BOARD_STOPS || !ids.every((id) => /^\d{1,5}$/.test(id))) {
    throw new EmtError("bad_request", `stops must be 1 to ${MAX_BOARD_STOPS} stop numbers`);
  }
  return ids.map((id) => String(Number(id))).sort((a, b) => a - b);
}
