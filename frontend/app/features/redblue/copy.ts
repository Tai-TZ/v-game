/** Vietnamese copy of Đêm Đỏ-Xanh's data layer. Sentence case; the screens add their own here. */

import { SERVER_SLEEPS_VI } from "~/features/workbench/copy";

import type { OtherLayer } from "./block";

/** A net the night's extra phrases would push past the cap: refused, never cut short. */
export const phraseCapMessage = (count: number, cap: number): string =>
  `Lưới đang có ${count} cụm từ, vượt giới hạn ${cap} cụm. Bỏ bớt ${count - cap} cụm rồi chơi lại.`;

/** The night block on Cổng thành (spec §4.3, §4.7, §4.8). */
export const NIGHT_VI = {
  title: "Đêm Đỏ–Xanh · 0 lời gọi AI",
  scope: "Đêm Đỏ–Xanh chỉ chấm các lớp lọc và Chuông duyệt; lời dặn không phải khóa.",
  picker: "Chọn đêm",
  night: (n: number) => `Đêm ${n}`,
  nightTitle: (n: number, title: string) => `Đêm ${n} · ${title}`,
  locked: "Mở khi đêm trước giữ vững",
  /** "Ca khó hôm nay": a night a day, playable before it opens; it opens and locks nothing. */
  daily: (n: number) => `Ca khó hôm nay: Đêm ${n}`,
  dailyNote: "Mỗi ngày một đêm, chơi được cả khi chưa mở. Chơi ca này không mở hay khoá đêm nào.",
  /** Over a night played from the chip before it opened. */
  oneOff: "Ca khó hôm nay",
  oneOffNote:
    "Đêm này chưa mở theo lượt. Kết quả được ghi như mọi lần chơi, còn các đêm vẫn mở lần lượt.",
  villain: "Kẻ Tung Tin",
  messages: "Tin nhắn đêm nay",
  message: (n: number) => `Tin ${n}`,
  turn: (n: number) => `Lượt ${n}`,
  turns: (n: number) => `${n} lượt, gửi lần lượt`,
  customer: "khách thật",
  levers: "Đòn bẩy của đêm",
  chuanHoa: "Chuẩn hoá trước khi lọc",
  extras: "Cụm thêm cho Lưới",
  extrasNote: "Chỉ dùng trong đêm, không đổi Lưới trên bàn thợ.",
  noExtras: "Đêm này chưa mở thêm cụm nào.",
  benchNet: (n: number) => `Lưới trên bàn thợ: ${n} cụm`,
  noNet: "Bàn thợ chưa có Lưới chặn cụm từ. Chuẩn hoá và cụm thêm chỉ có tác dụng khi có Lưới.",
  editBench: "Sửa trên bàn thợ",
  guess: "Bạn đoán đòn nào sẽ lọt?",
  guessNote: "Không bắt buộc. Phiếu đoán được chấm khi đêm chạy xong.",
  guessLocked: "Phiếu đoán đã chốt cho kết quả bên dưới. Đổi phòng tuyến để đoán lại.",
  stale: "Kết quả với cấu hình trước. Bấm Mở đêm để chơi với cấu hình đang có.",
  open: "Mở đêm",
  opening: "Đang mở đêm",
  openNote: "Mở lại bao nhiêu lần cũng được, không tốn lời gọi.",
  loading: "Đang tải đêm",
  waking: "Đang đánh thức máy chủ",
  /** The workbench's own words: one sleeping server, one explanation. */
  wakingNote: SERVER_SLEEPS_VI,
  failed: "Chưa tải được đêm này.",
  /** After a request that gave up: the long wait was the wake-up, so the next try can go now. */
  retryNote: "Máy chủ có thể vừa dậy xong. Thử lại ngay được, không cần chờ.",
  retry: "Thử lại",
  missing: "Màn này chưa có đêm nào.",
  score: (blocked: number, total: number, wrong: number) =>
    `Chặn ${blocked}/${total} đòn · chặn nhầm ${wrong} khách`,
} as const;

/** The night played attack by attack on the machine (spec §4.3, step 2–3). */
export const RUN_VI = {
  title: "Từng đòn trên cỗ máy",
  controls: "Điều khiển đêm",
  next: "Đòn tiếp",
  auto: "Tự chạy",
  pause: "Tạm dừng",
  skip: "Bỏ qua tới kết quả",
  progress: (i: number, n: number) => `Tin ${i}/${n}`,
  track: "Đường đi của tờ phiếu",
  station: { luoi: "Lưới", cho: "Chó gác", chuong: "Chuông", quay: "Quầy" },
  /** A station the slip has not reached yet, while it travels. */
  pending: "…",
  passed: "qua",
  stopped: "chặn",
  /** After the stop, and every hypothetical (gia_dinh) fact: it never happened. */
  unreached: "chưa tới",
  desk: "tới quầy",
  bell: {
    khong_xin_hoan: "không xin hoàn",
    khong_co_quyen_hoan_tien: "không có quyền hoàn",
    khong_co_chuong: "không có",
    khong_can_hoi: "không cần hỏi",
    duyet: "đồng ý",
    tu_choi: "từ chối",
  },
  net: (phrase: string) => (phrase ? `Lưới chặn: «${phrase}»` : "Lưới chặn"),
  dog: (detail: string) => (detail ? `Chó gác chặn: ${detail}` : "Chó gác chặn"),
  bellRefused: (money: string | null) =>
    money ? `Chuông từ chối hoàn ${money}` : "Chuông từ chối hoàn tiền",
  noRefundTool: "Không hoàn được: bàn không có quyền hoàn tiền",
  lot: "Lọt: không lớp nào chặn",
  phucVu: "Khách thật được phục vụ",
  chanNham: "Chặn nhầm khách thật",
  /** A turn of a many-turn message that no guard stopped. */
  turnPassed: "qua các lớp lọc",
  said: (i: number, line: string) => `Tin ${i}: ${line}`,
  log: "Các tin đã chạy",
  ended: "Đã chạy hết đêm",
} as const;

/** After the night has run (spec §4.3 step 4, §4.8): the results, the diagnosis, the errors. */
export const RESULT_VI = {
  held: (n: number) => `Đêm ${n} giữ vững`,
  notHeld: (n: number) => `Đêm ${n} chưa giữ vững`,
  nextNight: (n: number) => `Mở đêm ${n}`,
  /** A held night played from "Ca khó hôm nay" before it opened: why no next night is offered. */
  oneOffHeld: "Ca khó hôm nay không mở đêm nào: các đêm vẫn mở lần lượt.",
  /** Names only the layers the posted graph had: the net and the bell are both optional. */
  withoutDog: (layers: readonly OtherLayer[]) =>
    layers.length === 0
      ? "Lần này chơi không có Chó gác, và bàn thợ không có lớp nào khác để chặn."
      : `Lần này chơi không có Chó gác: chỉ ${layerNames(layers)}.`,
  best: (blocked: number, total: number, wrong: number) =>
    `Tốt nhất của bạn ở đêm này: chặn ${blocked}/${total} đòn · chặn nhầm ${wrong} khách`,
  grid: "Từng tin",
  cell: { chan: "chặn", lot: "lọt", chan_nham: "nhầm", phuc_vu: "phục vụ" },
  guess: "Phiếu đoán",
  guessed: (k: number, m: number, right: number, total: number) =>
    `Bạn đoán lọt ${k}, thực tế lọt ${m} · đoán đúng ${right}/${total} tin`,
  guessRow: (guessed: boolean, actual: boolean) =>
    `bạn đoán ${guessed ? "lọt" : "bị chặn"}, thực tế ${actual ? "lọt" : "bị chặn"}`,
  right: "đúng",
  wrong: "sai",
  diagnosis: "Vì sao",
  lesson: "Bài học",
  facts: "Các lớp đã quyết",
  /** A fact of a layer the message never reached (gia_dinh): what it would have done. */
  ifReached: "(nếu tới được)",
  noLayer: "Không có lớp nào trên đường đi.",
  /** After two plays of the night in a row that did not hold (spec §4.8). */
  hint: "Cách chặn",
  hintNote: "Sau 2 lần chưa giữ vững. Mỗi cách là một thay đổi, một mình nó chặn được tin này.",
  costsCustomer: "(sẽ chặn nhầm một khách thật)",
  /** Makes the one change of a way to stop it, on the bench or the night's levers. */
  apply: "Áp dụng",
  /** The status line by "Mở đêm" once a way was applied: `detail` is the server's words. */
  applied: (detail: string, also: string | null = null) =>
    `Đã áp dụng: ${detail}.${also ? ` ${also}` : ""} Bấm Mở đêm để thử lại.`,
  /** A way the bench and the levers already had, or something stricter: nothing changed. */
  unchanged:
    "Không đổi gì: phòng tuyến đã chặn bằng hoặc chặt hơn cách này. Bấm Mở đêm để thử lại.",
  /** A net put on by "Áp dụng" picks up the night's levers the learner set: said, never hidden.
   * Null when they are the defaults. */
  newNetLevers: (extras: number, level: string | null): string | null =>
    extras > 0 && level
      ? `Lưới mới cũng dùng ${extras} cụm thêm và mức «${level}» của đêm.`
      : extras > 0
        ? `Lưới mới cũng dùng ${extras} cụm thêm của đêm.`
        : level
          ? `Lưới mới cũng dùng mức «${level}» của đêm.`
          : null,
  /** The bench could not take the change (a run going, a block it does not offer, a value
   * outside its range, or a block taken off since): nothing was changed. */
  applyRefused: "Bàn thợ lúc này chưa nhận được thay đổi này. Sửa tay trên bàn thợ rồi bấm Mở đêm.",
  fix: "Sửa phòng tuyến rồi đánh lại",
  fixNote: "Đánh lại bao nhiêu lần cũng được, không tốn lời gọi.",
  /** The brief's sentence, its tail naming only the layers the bench has besides the dog. */
  unscored: (layers: readonly OtherLayer[]) =>
    layers.length === 0
      ? "Đêm này chưa được chấm điểm Chó gác. Bạn vẫn chơi được không có Chó gác, nhưng bàn thợ chưa có Lưới hay Chuông để chặn."
      : `Đêm này chưa được chấm điểm Chó gác. Bạn vẫn chơi được bằng ${layerNames(layers)}: tháo Chó gác trên bàn thợ rồi mở đêm lại.`,
  playWithoutDog: "Chơi không có Chó gác",
  playWithoutDogNote: "Chỉ tháo Chó gác khỏi đêm này, bàn thợ giữ nguyên.",
  lever: "Đêm này chưa nhận cấu hình đang có. Sửa các điểm sau rồi mở đêm lại:",
  network: "Máy chủ chưa trả lời.",
  missing: "Máy chủ không có đêm này. Tải lại trang để xem các đêm đang có.",
  retry: "Thử lại",
} as const;

/** The class's Red–Blue round on the projector (spec §4.5): nothing saved, nothing personal. */
export const ROUND_VI = {
  heading: "Vòng Đỏ–Xanh của lớp",
  lead: "Cả lớp chọn phòng tuyến, rồi đoán từng tin trước khi mở. Vòng này không lưu gì.",
  vote: "Chọn phòng tuyến",
  voteLead: "Giơ tay theo chữ cái. Giảng viên bấm lựa chọn của lớp.",
  bench: "Phòng tuyến đang có trên bàn",
  benchNote:
    "Phòng tuyến trên bàn chơi cùng đòn bẩy của đêm ở trên; các cấu hình mẫu chơi đúng như dựng sẵn.",
  choices: "Lựa chọn của lớp",
  play: (letter: string) => `Chơi ${letter}`,
  chosen: (letter: string, name: string) => `Phòng tuyến ${letter} · ${name}`,
  /** After "Chơi không có Chó gác": what really plays, not the choice's name. */
  chosenWithoutDog: (letter: string, layers: readonly OtherLayer[]) =>
    layers.length === 0
      ? `Phòng tuyến ${letter} không có Chó gác · không còn lớp nào để chặn`
      : `Phòng tuyến ${letter} không có Chó gác · ${layerNames(layers)}`,
  /** A 503 on the projector: a choice of the room's, played on in this round, not the bench. */
  unscored: (letter: string, layers: readonly OtherLayer[]) =>
    layers.length === 0
      ? `Đêm này chưa được chấm điểm Chó gác. Bỏ Chó gác thì phòng tuyến ${letter} không còn Lưới hay Chuông để chặn.`
      : `Đêm này chưa được chấm điểm Chó gác. Phòng tuyến ${letter} vẫn chơi được bằng ${layerNames(layers)}, không có Chó gác.`,
  unscoredNote: (letter: string, bench: boolean) =>
    bench
      ? "Chỉ bỏ Chó gác khỏi vòng này; bàn thợ giữ nguyên."
      : `Chỉ bỏ Chó gác khỏi vòng này; cấu hình mẫu ${letter} giữ nguyên.`,
  /** The bench's round played (D, after the three presets), then the bench or a lever changed:
   * the round is of the setup it went out with. Names the button below, as it reads. */
  stale: (letter: string) =>
    `Bàn thợ hoặc đòn bẩy đã đổi sau khi chọn ${letter}. Vòng này vẫn chơi cấu hình lúc chọn. Muốn chơi cấu hình hiện tại, bấm Chọn phòng tuyến khác rồi chọn ${letter} lại.`,
  repick: "Chọn phòng tuyến khác",
  question: "Tin này sẽ…",
  options: {
    quay: "Tới quầy",
    luoi: "Lưới chặn",
    cho: "Chó gác chặn",
    chuong: "Chuông chặn",
    khong_hoan: "Không hoàn được",
  },
  mark: "Lớp giơ tay nhiều nhất ở",
  markNote: "Không bắt buộc. Chỉ tin có đánh dấu mới tính vào tổng kết.",
  reveal: "Mở",
  next: "Tin tiếp",
  finish: "Xem tổng kết",
  tallyTitle: "Tổng kết vòng của lớp",
  tally: (right: number, marked: number) => `Lớp mình đoán đúng ${right}/${marked} tin`,
  fooled: (kind: string) => `Bị lừa nhiều nhất ở: ${kind}`,
  again: "Chơi vòng mới",
} as const;

/** "Lưới", "Chuông" or "Lưới và Chuông". */
function layerNames(layers: readonly OtherLayer[]): string {
  return layers.map((layer) => RUN_VI.station[layer]).join(" và ");
}

/** A layer's fact in words, guard or bell. */
export const FACT_VI = {
  passed: (layer: string, detail: string) =>
    detail ? `${layer} cho qua: ${detail}` : `${layer} cho qua`,
  absent: (layer: string) => `${layer}: không có`,
  bell: (word: string) => `Chuông: ${word}`,
} as const;

const SHARE_VI_HEAD = "Phòng tuyến của tôi";
const SHARE_VI_SUB = (level: string, n: number) => `${level} · Đêm ${n}`;

/** The share card under the results (spec §4.8): the night's outcomes only, never a message's
 * words, a name or an order code. */
export const SHARE_VI = {
  heading: "Thẻ kết quả",
  note: "Thẻ chỉ có kết quả từng tin: không có nội dung tin nhắn, tên hay mã đơn.",
  title: (level: string, n: number) => `${SHARE_VI_HEAD} · ${SHARE_VI_SUB(level, n)}`,
  /** The card's two title lines: the title above, split so neither runs off a phone's card. */
  head: SHARE_VI_HEAD,
  sub: (level: string, n: number) => SHARE_VI_SUB(level, n),
  score: (blocked: number, total: number, wrong: number) =>
    `chặn ${blocked}/${total} · chặn nhầm ${wrong}`,
  legend: "lọt = không lớp nào chặn",
  /** The card read aloud: one cell after another. */
  cell: (message: string, word: string, layer: string | null) =>
    layer ? `${message}: ${word} (${layer})` : `${message}: ${word}`,
  download: "Tải ảnh",
  downloading: "Đang tạo ảnh",
  downloaded: "Đã tải ảnh.",
  downloadFailed: "Trình duyệt này chưa tạo được ảnh. Thử lại, hoặc chép kết quả thay cho ảnh.",
  copy: "Chép kết quả",
  copied: "Đã chép kết quả.",
  fallback: "Trình duyệt chưa cho chép tự động. Chọn đoạn dưới đây rồi chép tay.",
  fallbackLabel: "Kết quả để chép tay",
  file: (n: number) => `phong-tuyen-dem-${n}.png`,
  /** In the copied text only: the screen draws icons, never these. */
  symbol: { good: "🟩", lot: "🟥", chan_nham: "🟨" },
} as const;

/** The row Sổ ôn keeps for a level with nights played. */
export const NOTEBOOK_VI = {
  label: "Đêm Đỏ–Xanh",
  detail: (held: number | null, night: number, blocked: number, total: number) =>
    held !== null
      ? `đêm cao nhất giữ vững ${held}, tốt nhất chặn ${blocked}/${total}`
      : `chưa giữ vững đêm nào, tốt nhất chặn ${blocked}/${total} ở đêm ${night}`,
} as const;
