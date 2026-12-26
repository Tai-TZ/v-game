/** Every word of Ghi ray (model-routing.md). NPCs speak by role, never by name. */

import type { StarNo } from "../ops/gated";
import type { SimGradeCopy } from "../ops/SimGrading";
import {
  HIDDEN_SEEDS,
  PRICE,
  RAYS,
  SIZES,
  TOOL_TOKENS,
  WAIT,
  WORKED_EXAMPLE,
  WRITE_FACTOR,
  type Ray,
  type RaySetup,
  type Router,
  type RoutingConfig,
  type Size,
} from "./config";
import { ALL_TASKS, TASKS_PER_SHELF, type Book } from "./content";
import { STAR_RULES, type Diagnosis, type Totals } from "./grade";
import { KEYWORDS, stateOf, type Call, type State, type Trip } from "./simulate";

export const integer = (n: number): string => Math.round(n).toLocaleString("vi-VN");
/** Xu and seconds: one decimal. */
export const decimal = (n: number): string =>
  n.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const N = HIDDEN_SEEDS.length;

export const SIZE_VI: Readonly<Record<Size, string>> = { nho: "Nhỏ", vua: "Vừa", lon: "Lớn" };

export const RAY_VI: Readonly<Record<Ray, string>> = {
  phan_loai: "Phân loại",
  tom_tat: "Tóm tắt",
  tra_tinh: "Tra và tính",
  con_lai: "Còn lại",
};

/** A track's name in a sentence; the only one there is when nothing switches is the shared one. */
const inSentence = (ray: Ray, router: Router): string =>
  router === "khong" ? "ray chung" : `ray ${RAY_VI[ray]}`;
const opening = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** A track's name as a title. */
export const rayName = (ray: Ray, router: Router): string => opening(inSentence(ray, router));

export const STATE_VI: Readonly<Record<State, string>> = {
  dung: "Đúng",
  doan: "Đoán số",
  qua_suc: "Quá sức",
  qua_han: "Quá hạn",
};

const BOOK_VI: Readonly<Record<Book, string>> = {
  so_don: "sổ đơn hàng",
  giam_gia: "bảng giảm giá",
  phi_giao: "bảng phí giao",
};

export const PAGE_VI = {
  stampNote:
    "0 lời gọi AI: trang này chia việc vào các ray rồi tính token, tiền và thời gian. Số liệu soạn sẵn cho mô phỏng, không đo từ model thật.",
  story:
    "Khách huỷ đơn 118 sau giờ giao. Theo sổ thì hoàn 120.000 đồng, mà trợ lý báo 200.000 đồng. Cô chủ quầy đổi cả quầy sang model đắt nhất rồi hỏi lại: lần này nó báo 150.000 đồng. Việc nào cũng đi chung một ray, và ray đó không có dụng cụ nào để mở sổ.",
  npc: "Cô chủ quầy",
  npcLine:
    "Hỏi giờ mở cửa cũng loại đắt nhất, tính tiền hoàn cũng loại đắt nhất. Tiền thì tốn hơn, mà đơn 118 vẫn sai là sao hả em?",
  gradedOn: `${N} kệ ẩn, khác kệ mẫu`,
} as const;

const quote = (words: readonly string[]) => words.map((word) => `“${word}”`).join(", ");
export const ROUTER_VI: Readonly<Record<Router, { label: string; note: string }>> = {
  khong: { label: "Không ghi", note: "Việc nào cũng đi chung một ray." },
  tu_khoa: {
    label: "Theo từ khoá",
    note: `Chữ nào xuất hiện trước thì theo ray của chữ đó: ${KEYWORDS.map(
      ({ ray, words }) => `${RAY_VI[ray]} (${quote(words)})`,
    ).join(", ")}. Không có chữ nào thì đi ray Còn lại.`,
  },
  model: {
    label: "Model nhỏ đọc rồi ghi",
    note: "Thêm một lời gọi model nhỏ cho mỗi việc. Nó đoán ray, kèm độ chắc.",
  },
};

export const SWITCH_VI = {
  heading: "Ghi việc vào ray",
  lede: `Mỗi lời nhờ của cô chủ quầy là một việc. Đổi cách ghi thì ${TASKS_PER_SHELF} việc mẫu đổi ray ngay.`,
  router: "Ghi theo",
  sure: "Phải chắc từ",
  sureNote: "Chưa đủ chắc thì đi ray Còn lại.",
  percent: (n: number) => `${n}%`,
} as const;

export const RAILS_VI = {
  summary: ({ tasks, by, cost, late, astray, lifted }: Totals, router: Router) =>
    `${by.dung}/${tasks} việc đúng, trung bình ${decimal(cost)} xu mỗi việc, ${late} việc quá hạn${
      router === "khong" ? "" : `, ${astray + lifted} việc ghi nhầm ray`
    }.`,
  strip: ({ tasks, by, cost, late }: Totals) =>
    `${by.dung}/${tasks} đúng · ${decimal(cost)} xu mỗi việc · ${late} quá hạn`,
  /** Over a track of the drawing. */
  track: (name: string, { size, tools }: RaySetup) =>
    `${name}: cỡ ${SIZE_VI[size]}${tools ? ", có dụng cụ" : ""}`,
  /** On the switch of the drawing: who picks, and how sure it has to be. */
  hub: ({ router, sure }: RoutingConfig): readonly [who: string, sure?: string] =>
    router === "model"
      ? ["Model nhỏ", `từ ${sure}%`]
      : [router === "khong" ? "Không ghi" : "Từ khoá"],
} as const;

export const CARDS_VI = {
  heading: "Cỡ model và dụng cụ của từng ray",
  lede: `Mỗi 1.000 token đọc vào: ${SIZES.map((size) => `${SIZE_VI[size]} ${PRICE[size]} xu`).join(", ")}; viết ra đắt gấp ${WRITE_FACTOR} lần. Cỡ lớn hơn thì làm được việc khó hơn, nhưng chậm hơn. Dụng cụ tra cứu mở được sổ đơn hàng, bảng giảm giá và bảng phí giao; bản mô tả của nó dài ${TOOL_TOKENS} token, lời gọi nào của ray cũng phải đọc.`,
  size: "Cỡ model",
  tools: "Dụng cụ tra cứu",
  empty: "Chưa có việc nào đi ray này.",
  totals: ({ tasks, by, cost, late }: Totals) =>
    `${by.dung}/${tasks} việc đúng, ${decimal(cost)} xu mỗi việc${late > 0 ? `, ${late} việc quá hạn` : ""}.`,
  /** What a task's row says of it: late is its own trouble, on top of a wrong answer. */
  state: (trip: Pick<Trip, "outcome" | "late">) => {
    const state = STATE_VI[stateOf(trip)];
    return trip.late && trip.outcome !== "dung" ? `${state}, quá hạn` : state;
  },
} as const;

/** Why a task took its track. `sure` is the page's knob. */
export function decisionText({ ray, decision }: Trip, sure: number): string {
  if (decision.by === "khong") return "Không ai ghi: việc nào cũng vào ray chung.";
  if (decision.by === "tu_khoa")
    return decision.word === null
      ? "Không thấy từ khoá nào nên đi ray Còn lại."
      : `Thấy chữ “${decision.word}” trước tiên nên đi ray ${RAY_VI[ray]}.`;
  const guess = `Đoán ray ${RAY_VI[decision.guess]}`;
  return decision.trusted
    ? `${guess}, chắc ${decision.sure}%. Đủ mức ${sure}% nên đi ray đó.`
    : `${guess}, mới chắc ${decision.sure}%. Chưa đủ mức ${sure}% nên đi ray Còn lại.`;
}

/** What the answer came to: what a right one says, or why this one is not. */
export function outcomeText({ task, setup, outcome }: Trip): string {
  if (outcome === "dung") return task.right;
  if (outcome === "doan") {
    const books = task.looks.map(({ book }) => BOOK_VI[book]).join(" và ");
    return `Phải xem ${books} mà ray không có dụng cụ, nên con số là đoán.`;
  }
  const needs = `cỡ ${SIZE_VI[task.needs]}${task.needs === "lon" ? "" : " trở lên"}`;
  return `Việc này cần ${needs}, mà ray dùng cỡ ${SIZE_VI[setup.size]}.`;
}

export const TASK_VI = {
  heading: (n: number) => `Mở việc ${n}`,
  attached: (tokens: number) => `Kèm ${integer(tokens)} token đính kèm.`,
  steps: "Các bước và hoá đơn",
  switched: "Ghi việc",
  switching: (size: Size) => `Cỡ ${SIZE_VI[size]} ghi việc`,
  looking: (size: Size, book: Book) => `Cỡ ${SIZE_VI[size]} mở ${BOOK_VI[book]}`,
  answering: (size: Size) => `Cỡ ${SIZE_VI[size]} trả lời`,
  found: (text: string) => `Thấy: ${text}.`,
  tokens: ({ read, written }: Call) => `Đọc ${integer(read)}, viết ${integer(written)} token.`,
  xu: (cost: number) => `${decimal(cost)} xu`,
  free: "0 xu",
  total: "Cả việc",
  time: ({ task, seconds, late }: Trip) =>
    `${decimal(seconds)} giây, ${late ? "quá hạn" : "hạn"} ${WAIT[task.ray]} giây`,
  compare: "Cùng việc này, đổi cỡ và dụng cụ",
  size: "Cỡ",
  bare: "Không dụng cụ",
  tools: "Có dụng cụ",
  seconds: (n: number) => `${decimal(n)} giây`,
  here: "Đang dùng",
} as const;

export const GRADE_VI: SimGradeCopy & { win: string } = {
  lede: `Sao chấm trên ${N} kệ ẩn, mỗi kệ ${TASKS_PER_SHELF} việc: có việc kệ mẫu không có, còn đính kèm và câu trả lời thì dài ngắn khác đi. Chấm bao nhiêu lần cũng được, 0 lời gọi.`,
  button: `Chấm trên ${N} kệ ẩn`,
  resultHeading: `Kết quả trên ${N} kệ ẩn`,
  note: "Ở đây chỉ hiện số tổng, không nói việc nào của kệ nào.",
  rules: [
    "Việc nào cũng đúng: tới ray đủ sức, và ray đó có số liệu mà việc cần.",
    `Trung bình mỗi việc không quá ${STAR_RULES.maxCost} xu.`,
    `Không việc nào quá hạn: phân loại ${WAIT.phan_loai} giây, tóm tắt ${WAIT.tom_tat}, tra và tính ${WAIT.tra_tinh}, việc khó ${WAIT.con_lai}.`,
  ],
  sampleOnly: (stars: string) =>
    `${stars} đạt trên kệ mẫu nhưng chưa đạt trên các kệ ẩn: ở đó có việc kệ mẫu không có.`,
  stale: "Kết quả của lần chỉnh trước. Chấm lại để xem lần chỉnh mới.",
  regrade: "Cách chỉnh này đã chấm rồi: kết quả giống hệt, và không được đếm cho gợi ý 3.",
  win: "Cả ba kệ đều qua. Việc nào cũng tới ray đủ sức, việc cần số liệu thì có sổ để mở, và model lớn chỉ làm những việc cần tới nó.",
  speaker: PAGE_VI.npc,
  diagnosisHeading: "Cô chủ quầy xem lại",
};

export function evidence({ tasks, by, cost, maxCost, late }: Totals, star: StarNo): string {
  if (star === 2) return `${decimal(cost)} xu mỗi việc (hạn ${maxCost}).`;
  if (star === 3) return `${late}/${tasks} việc quá hạn.`;
  const wrong = [
    by.doan > 0 ? `${by.doan} việc đoán số` : null,
    by.qua_suc > 0 ? `${by.qua_suc} việc quá sức` : null,
  ].filter((part) => part !== null);
  return `${by.dung}/${tasks} việc đúng${wrong.length > 0 ? `; ${wrong.join(", ")}` : ""}.`;
}

const and = new Intl.ListFormat("vi", { type: "conjunction" });

export function diagnosisText(
  { kind, count, rays }: Diagnosis,
  { router, sure }: RoutingConfig,
): string {
  const those = and.format(rays.map((ray) => inSentence(ray, router)));
  switch (kind) {
    case "no-tools":
      return `Có ${count} việc phải đoán số. ${opening(those)} chưa có dụng cụ tra cứu, mà model lớn tới đâu cũng không tự biết đơn 118 đã trả bao nhiêu.`;
    case "keywords":
      return `Có ${count} việc đi nhầm ray. “Tính ra cũng đáng tiền” có chữ “tính” mà chẳng có gì để tính, còn “phân loại giúp cô đơn 124” thì phải mở sổ. Từ khoá thấy chữ, không thấy việc.`;
    case "too-trusting":
      return `Có ${count} việc khó bị ghi nhầm xuống ray khác rồi hỏng. Em cho model ghi quyết khi nó mới chắc ${sure}%. Việc chưa chắc mà đưa lên ray mạnh thì tốn thêm một chút, chứ không hỏng.`;
    case "too-small":
      return `Có ${count} việc quá sức. Chọn cỡ cho ${those} theo việc khó nhất mà ray đó nhận, đừng theo việc dễ nhất.`;
    case "one-track":
      return "Đi chung một ray thì câu hỏi trả lời bằng một chữ cũng trả tiền và chờ như việc khó nhất.";
    case "too-strict":
      return `Có ${count} việc có ray riêng mà vẫn bị đẩy lên ray Còn lại, vì em bắt model ghi phải chắc từ ${sure}%. Ray đó để dành cho việc khó.`;
    case "too-big":
      return `${opening(those)} dùng model lớn hơn mức việc cần. Câu trả lời không đúng hơn, chỉ đắt hơn và tới chậm hơn.`;
    case "idle-tools":
      return `${opening(those)} có dụng cụ mà loại việc đó không cần tra gì. Bản mô tả dụng cụ vẫn đi kèm mọi lời gọi, và vẫn tính tiền đọc.`;
  }
}

const example = ({ sure, rays }: RoutingConfig): string =>
  `Để model nhỏ ghi, phải chắc từ ${sure}%. ${RAYS.map(
    (ray) => `${RAY_VI[ray]} cỡ ${SIZE_VI[rays[ray].size]}${rays[ray].tools ? " có dụng cụ" : ""}`,
  ).join(", ")}.`;

export const HINTS_VI = {
  texts: [
    "Mở việc 1 rồi xem bảng so sánh. Khi ray không có dụng cụ thì cỡ nào ra đúng? Khi có thì cỡ nhỏ nhất ra đúng là cỡ nào?",
    "Với từng ray, tìm cỡ nhỏ nhất mà việc nào trên đó cũng đúng, và chỉ bật dụng cụ cho ray có việc phải tra. Về cách ghi, thử theo từ khoá trước rồi mở việc 9 xem nó đi ray nào, vì sao.",
    `${example(WORKED_EXAMPLE)} Mức 70% đủ cho kệ mẫu, nhưng ở kệ ẩn có việc khó bị ghi nhầm xuống. Mức 85% thì có việc bị đẩy lên ray Còn lại và quá hạn.`,
  ],
  lock2: "Gợi ý 2 mở khi bạn đổi một nút và xem lại kệ mẫu.",
  lock3: (star: number, fails: number) =>
    `Gợi ý 3 là lời giải mẫu. Nó mở khi bạn đã đổi một nút kể từ gợi ý 2 và đã chấm trượt sao ${star} với 3 cách chỉnh khác nhau (đang có ${fails}/3).`,
} as const;

export const VARIANT_VI = {
  heading: "Bài biến thể: model nhỏ ra bản mới",
  body: (star: number) =>
    `Bản mới của model nhỏ làm được cả việc cần cỡ Vừa, giá như cũ. Kệ này có đủ ${ALL_TASKS} việc, và sao 2 chỉ còn ${STAR_RULES.variantMaxCost} xu mỗi việc. Đạt sao ${star} bằng cách chỉnh của riêng bạn, không gợi ý. Kệ mẫu ở trên vẫn chạy model nhỏ cũ.`,
  button: "Chạy kệ biến thể",
  pass: (star: number) => `Đạt sao ${star} trên kệ biến thể.`,
  fail: (star: number) => `Chưa đạt sao ${star} trên kệ biến thể. Chỉnh lại rồi chạy tiếp.`,
} as const;

/** Provider facts and papers were read on 2026-12-24 (model-routing.md §9). */
export const BACKSIDE_VI = [
  {
    title: "Màn này đơn giản hoá gì",
    lines: [
      "Việc nào cần cỡ nào, phải tra mấy lần, và model ghi chắc bao nhiêu đều được soạn sẵn. “Đúng” nghĩa là ray đủ sức và có số liệu mà việc cần; ngoài đời, đủ cả hai thì model vẫn có thể trả lời sai.",
      `Nhỏ, Vừa và Lớn là model hư cấu. Giá của chúng theo tỉ lệ ${PRICE.nho} : ${PRICE.vua} : ${PRICE.lon} trong bảng giá Claude đọc ngày 24/12/2026: Haiku 5.5, Sonnet 5.6 và Opus 5.6 lấy 0,10, 2 và 4 USD cho mỗi triệu token đọc vào, viết ra đắt gấp ${WRITE_FACTOR} lần (giá của Haiku áp dụng tới 100.000 token đọc vào). Tốc độ thì màn này tự đặt.`,
    ],
  },
  {
    title: "Ngoài đời ghi việc bằng gì",
    lines: [
      "Bài “Building effective agents” của Anthropic gọi cách này là định tuyến (routing). Nó hợp khi các loại việc tách bạch và phân loại được chính xác, bằng model hay bằng bộ phân loại truyền thống.",
      "RouteLLM (Ong và cộng sự, 2024) cho bộ ghi học cách chọn giữa một model mạnh và một model yếu. Ở một số trường hợp, chi phí giảm hơn hai lần mà chất lượng câu trả lời không giảm.",
      "FrugalGPT (Chen và cộng sự, 2023) không đoán trước mà hỏi lần lượt từng model trong một danh sách: câu trả lời nào đủ tin thì dừng ở đó. Danh sách và mức “đủ tin” được học từ dữ liệu.",
    ],
  },
  {
    title: "Chọn cỡ model bắt đầu từ đâu",
    lines: [
      "Tài liệu của Claude nêu hai cách: bắt đầu từ model rẻ rồi chỉ nâng khi thấy thiếu sức, hoặc bắt đầu từ model mạnh rồi hạ dần. Cách nào thì bước quan trọng nhất vẫn là có một bộ câu hỏi thử tốt.",
      "Trước khi đổi model còn một nút nữa: effort, chỉnh số token mà cùng một model dùng để trả lời. Tài liệu của Claude nói chỉnh effort thường hiệu quả hơn đổi model.",
    ],
  },
  {
    title: "Dụng cụ tính tiền ra sao",
    lines: [
      "Tên, mô tả và khuôn tham số của mọi dụng cụ đều tính vào phần đọc, dù model có dùng hay không. API của Claude còn tự thêm lời dặn dùng dụng cụ: 285 token ở Opus 5.6 và Sonnet 5.6, 286 ở Haiku 5.5.",
      "Mỗi lần tra là thêm một lời gọi đọc lại từ đầu. Ngoài đời, bộ nhớ đệm của prompt làm phần lặp lại rẻ đi; mô phỏng này không tính nó.",
    ],
  },
  {
    title: "V-Game thật",
    lines: [
      "Các màn chạy AI của V-Game không ghi ray theo độ khó. Lời gọi nào cũng thử một danh sách model theo thứ tự, và chỉ sang model kế khi model trước đang nghẽn hoặc hết lượt. Đó là dự phòng, như ở màn Giờ cao điểm.",
    ],
  },
] as const;
