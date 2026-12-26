/**
 * The knobs of Ghi ray (model-routing.md §5), what a model costs and how fast it is (§4), and
 * the settings its calibration gate pins: the starter and the reference. Every number here was
 * chosen for the simulation; only the price ratios come from a real price list (§9).
 */

/** Who picks a task's track: nobody, the first keyword in it, or a small model's guess. */
export type Router = "khong" | "tu_khoa" | "model";
/** The four tracks, and the four kinds of task they are named for. */
export type Ray = "phan_loai" | "tom_tat" | "tra_tinh" | "con_lai";
export type Size = "nho" | "vua" | "lon";

export interface RaySetup {
  size: Size;
  /** The lookup tools: the order ledger, the discounts and the delivery fees. */
  tools: boolean;
}

export interface RoutingConfig {
  router: Router;
  /** Percent. A guess less sure than this goes to Còn lại; read only when a model switches. */
  sure: number;
  rays: Readonly<Record<Ray, RaySetup>>;
}

export const ROUTERS: readonly Router[] = ["khong", "tu_khoa", "model"];
export const RAYS: readonly Ray[] = ["phan_loai", "tom_tat", "tra_tinh", "con_lai"];
export const SIZES: readonly Size[] = ["nho", "vua", "lon"];
export const SURE_MIN = 50;
export const SURE_MAX = 95;
export const SURE_STEP = 5;

/** How demanding a task each size is up to. */
export type Strength = Readonly<Record<Size, number>>;
export const STRENGTH: Strength = { nho: 1, vua: 2, lon: 3 };
/** The variant's news: a small model as able as the middle one, at the old price. */
export const NEW_SMALL: Strength = { ...STRENGTH, nho: 2 };

/** Xu for 1,000 tokens read; a token written costs `WRITE_FACTOR` times as much. */
export const PRICE: Readonly<Record<Size, number>> = { nho: 1, vua: 20, lon: 40 };
export const WRITE_FACTOR = 5;
/** Seconds to the first word, then tokens a second. */
export const FIRST_WORD: Readonly<Record<Size, number>> = { nho: 0.4, vua: 0.8, lon: 1.5 };
export const SPEED: Readonly<Record<Size, number>> = { nho: 150, vua: 80, lon: 50 };

/** Tokens in every request on a track: its instructions, and the tools' description if it has it. */
export const SYSTEM_TOKENS = 150;
export const TOOL_TOKENS = 650;
/** One lookup: tokens the model writes to ask, tokens that come back, seconds it takes. */
export const LOOK_WRITTEN = 50;
export const LOOK_READ = 60;
export const LOOK_SECONDS = 0.3;
/** The small model that switches: its instructions, and its one-line answer. */
export const SWITCH_TOKENS = 200;
export const SWITCH_WRITTEN = 8;

/** Seconds the owner waits for each kind of task before it is late. */
export const WAIT: Readonly<Record<Ray, number>> = {
  phan_loai: 2,
  tom_tat: 6,
  tra_tinh: 8,
  con_lai: 20,
};

export const SAMPLE_SEED = 0;
export const HIDDEN_SEEDS = [7, 18, 25] as const;
export const VARIANT_SEED = 5;

/** The incident of the story: one track for everything, the biggest model, and no ledger. */
const NO_LEDGER: RaySetup = { size: "lon", tools: false };
export const STARTER: RoutingConfig = {
  router: "khong",
  sure: SURE_MIN,
  rays: { phan_loai: NO_LEDGER, tom_tat: NO_LEDGER, tra_tinh: NO_LEDGER, con_lai: NO_LEDGER },
};

/** Hint 3's settings, and the reference the calibration test holds to 3 stars. */
export const WORKED_EXAMPLE: RoutingConfig = {
  router: "model",
  sure: 75,
  rays: {
    phan_loai: { size: "nho", tools: false },
    tom_tat: { size: "vua", tools: false },
    tra_tinh: { size: "vua", tools: true },
    con_lai: { size: "lon", tools: true },
  },
};

/** The tracks a task can reach: Còn lại alone when nothing switches. */
export const openRays = (router: Router): readonly Ray[] =>
  router === "khong" ? ["con_lai"] : RAYS;

/**
 * Same simulation, same key: a knob nothing reads (the sureness without a model that switches,
 * a track without a switch) is left out, so moving it does not make a new configuration.
 */
export const routingKey = ({ router, sure, rays }: RoutingConfig): string =>
  [
    router === "model" ? `model${sure}` : router,
    ...openRays(router).map((ray) => `${ray}-${rays[ray].size}${rays[ray].tools ? "+" : ""}`),
  ].join(".");
