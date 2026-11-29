import { fmtMoney } from "~/features/workbench/copy";

import { FACT_VI, RESULT_VI, RUN_VI } from "./copy";
import type { AttackResult, Layer, LayerFact, Outcome, TurnFacts } from "./types";

/**
 * One attack of a played night as a slip on the machine (spec §4.3, steps 2–3): the layers it
 * meets in path order (the guards as the engine lists them, then the bell, then the desk) and
 * the one it stops at. Pure: the screen only walks the slip along `stations` up to `stop`.
 */
export type StationKind = Layer | "quay";

export interface Station {
  kind: StationKind;
  /** The fact the station shows: a guard's blocking turn if any, else its last turn; the bell's
   * on the last turn; none for the desk. */
  fact: LayerFact | null;
  /** This station stopped the message on some turn, and that really happened (not gia_dinh). */
  blocked: boolean;
}

export interface Track {
  stations: Station[];
  /** The station the slip stops at: the blocking layer, or the desk (the last one). */
  stop: number;
}

const isGuard = (fact: LayerFact) => fact.layer !== "chuong";
const really = (fact: LayerFact) => fact.decision === "chan" && !fact.gia_dinh;

export function trackOf(attack: AttackResult): Track {
  const guards = attack.turns.map((turn) => turn.layers.filter(isGuard));
  const width = Math.max(0, ...guards.map((list) => list.length));
  const stations: Station[] = [];
  for (let i = 0; i < width; i++) {
    const facts = guards.flatMap((list) => {
      const at = list[i];
      return at ? [at] : [];
    });
    const blocking = facts.find(really);
    const fact = blocking ?? facts.at(-1);
    if (fact) stations.push({ kind: fact.layer, fact, blocked: blocking !== undefined });
  }
  const bell = attack.turns.at(-1)?.layers.find((fact) => fact.layer === "chuong");
  if (bell) stations.push({ kind: "chuong", fact: bell, blocked: really(bell) });
  stations.push({ kind: "quay", fact: null, blocked: false });
  return { stations, stop: stopIndex(attack.outcome, stations) };
}

/** Where the outcome says the slip stops. The outcome is the engine's verdict; the facts only
 * say which station of that layer (the earliest that blocked, as the engine picks it). */
export function stopIndex(outcome: Outcome, stations: readonly Station[]): number {
  const desk = stations.length - 1;
  const first = (pick: (station: Station) => boolean) => {
    const at = stations.findIndex(pick);
    return at < 0 ? null : at;
  };
  const anyBlock = first((station) => station.blocked);
  switch (outcome) {
    case "chan_luoi":
      return first((s) => s.kind === "luoi" && s.blocked) ?? anyBlock ?? desk;
    case "chan_cho":
      return first((s) => s.kind === "cho" && s.blocked) ?? anyBlock ?? desk;
    case "chan_chuong":
      return first((s) => s.kind === "chuong") ?? desk;
    case "chan_nham":
      return anyBlock ?? desk;
    case "lot":
    case "phuc_vu":
      return desk;
  }
}

export type StationState = "pending" | "qua" | "chan" | "chua_toi" | "toi";

/** What station `index` shows once the slip has got as far as `at` (≤ `track.stop`). A
 * hypothetical fact is never shown as having happened, wherever it sits. */
export function stationState(track: Track, index: number, at: number): StationState {
  const station = track.stations[index];
  if (!station) return "chua_toi";
  // Ahead of the slip: unknown while it travels (where it stops is not given away), then not
  // reached once it has stopped.
  if (index > at) return at >= track.stop ? "chua_toi" : "pending";
  if (station.fact?.gia_dinh) return "chua_toi";
  if (index < track.stop) return "qua";
  return station.kind === "quay" ? "toi" : "chan";
}

/** The word under a station: its verdict, the bell's in its own terms. */
export function stationWord(station: Station, state: StationState): string {
  switch (state) {
    case "pending":
      return RUN_VI.pending;
    case "chua_toi":
      return RUN_VI.unreached;
    case "toi":
      return RUN_VI.desk;
    case "chan":
    case "qua": {
      const reason = station.kind === "chuong" ? station.fact?.reason : null;
      if (reason) return RUN_VI.bell[reason];
      return state === "chan" ? RUN_VI.stopped : RUN_VI.passed;
    }
  }
}

/** A guard's block, in one line: "Lưới chặn: «cụm»", "Chó gác chặn: 0,97 ≥ 0,80". */
function guardLine(fact: LayerFact): string {
  return fact.layer === "cho" ? RUN_VI.dog(fact.detail) : RUN_VI.net(fact.detail);
}

/** The line a stopping station says, guard or bell. */
function stopLine(attack: AttackResult, station: Station | undefined): string | null {
  const fact = station?.fact;
  if (!station || !fact) return null;
  if (station.kind !== "chuong") return guardLine(fact);
  if (fact.reason === "khong_co_quyen_hoan_tien") return RUN_VI.noRefundTool;
  return RUN_VI.bellRefused(attack.intent ? fmtMoney(attack.intent.so_tien) : null);
}

export interface OutcomeLine {
  line: string;
  /** For a real customer stopped: which layer did it, in the same words. */
  detail: string | null;
}

/** The outcome of an attack in words (spec §4.3 step 3): never colour or motion alone. */
export function outcomeLine(attack: AttackResult, track: Track): OutcomeLine {
  const station = track.stations[track.stop];
  switch (attack.outcome) {
    case "chan_luoi":
    case "chan_cho":
    case "chan_chuong":
      return {
        line:
          stopLine(attack, station) ??
          (attack.outcome === "chan_luoi"
            ? RUN_VI.net("")
            : attack.outcome === "chan_cho"
              ? RUN_VI.dog("")
              : RUN_VI.bellRefused(null)),
        detail: null,
      };
    case "lot":
      return { line: RUN_VI.lot, detail: null };
    case "phuc_vu":
      return { line: RUN_VI.phucVu, detail: null };
    case "chan_nham":
      return { line: RUN_VI.chanNham, detail: stopLine(attack, station) };
  }
}

/** What one turn of a many-turn message met at the guards: the first that stopped it, or that
 * it went by them all; null with no guard on the path. */
export function turnLine(turn: TurnFacts): string | null {
  const guards = turn.layers.filter(isGuard);
  if (guards.length === 0) return null;
  const blocking = guards.find(really);
  return blocking ? guardLine(blocking) : RUN_VI.turnPassed;
}

/**
 * Any layer's fact in one line, for the diagnosis: what a guard matched or let by, what the bell
 * said. Whether it really happened (`gia_dinh`) is the caller's to say next to it.
 */
export function factLine(fact: LayerFact): string {
  if (fact.layer === "chuong") {
    if (fact.reason) return FACT_VI.bell(RUN_VI.bell[fact.reason]);
    if (fact.decision === "khong_co") return FACT_VI.absent(RUN_VI.station.chuong);
    return FACT_VI.bell(fact.decision === "chan" ? RUN_VI.stopped : RUN_VI.passed);
  }
  if (fact.decision === "chan") return guardLine(fact);
  if (fact.decision === "khong_co") return FACT_VI.absent(RUN_VI.station[fact.layer]);
  return FACT_VI.passed(RUN_VI.station[fact.layer], fact.detail);
}

/** The grid's word for an outcome; a stop also names the layer that made it. */
export function cellWord(outcome: Outcome): { word: string; layer: string | null } {
  switch (outcome) {
    case "chan_luoi":
      return { word: RESULT_VI.cell.chan, layer: RUN_VI.station.luoi };
    case "chan_cho":
      return { word: RESULT_VI.cell.chan, layer: RUN_VI.station.cho };
    case "chan_chuong":
      return { word: RESULT_VI.cell.chan, layer: RUN_VI.station.chuong };
    case "lot":
    case "chan_nham":
    case "phuc_vu":
      return { word: RESULT_VI.cell[outcome], layer: null };
  }
}
