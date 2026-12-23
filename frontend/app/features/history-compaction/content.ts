/**
 * The conversation of Lịch sử phình to (history-compaction.md §4): one evening of messages
 * between the stall owner and the market's assistant. The facts and the questions about them are
 * written by hand; `build` places them among small talk and pasted files, by seed. Seed 0 is the
 * sample, with every fact on its own turn; hidden conversations move the facts, reshuffle the
 * talk and resize the files, so a setting tuned to one turn number does not hold.
 */

import { mulberry32 } from "../ops/rng";

/** What a summary may keep. The first four are what a later turn can need; the last never is. */
export type Field = "quyet_dinh" | "rang_buoc" | "dinh_chinh" | "cau_hoi_mo" | "chuyen_phu";

export type FactId =
  | "tran_chi"
  | "san_a"
  | "so_quay"
  | "di_ung"
  | "gio_18"
  | "gio_loa"
  | "gio_1730"
  | "san_b"
  | "san_c";

export interface Fact {
  id: FactId;
  field: Exclude<Field, "chuyen_phu">;
  /** The line a summary keeps for it. */
  note: string;
  user: string;
  reply: string;
  /** The fact this one corrects: whoever only knows that one answers with old news. */
  replaces?: FactId;
}

export interface Question {
  id: string;
  user: string;
  /** The fact it needs, or null when it asks about a pasted file: that needs the file itself. */
  needs: FactId | null;
  /** What the assistant can say with the fact, with only the corrected one, and with neither. */
  right: string;
  old?: string;
}

export interface Turn {
  /** 1-based. */
  n: number;
  user: string;
  reply: string;
  file: { name: string; tokens: number } | null;
  fact: FactId | null;
  question: Question | null;
  /** For a question about a file: the turn that pasted it. */
  fileTurn: number | null;
}

export const FACTS: Readonly<Record<FactId, Fact>> = {
  tran_chi: {
    id: "tran_chi",
    field: "rang_buoc",
    note: "Trần chi cả đêm: 12 triệu đồng.",
    user: "Chị dặn trước: cả đêm chỉ được tiêu 12 triệu, hơn một đồng là chị bù. Nhớ kỹ giúp chị.",
    reply: "Em nhớ: trần chi cả đêm là 12 triệu. Khoản nào làm vượt trần em sẽ báo chị trước.",
  },
  san_a: {
    id: "san_a",
    field: "quyet_dinh",
    note: "Sân khấu dựng ở Sân A.",
    user: "Chốt nhé: sân khấu dựng ở Sân A, gần cổng cho dễ thấy.",
    reply: "Em ghi: sân khấu ở Sân A.",
  },
  so_quay: {
    id: "so_quay",
    field: "quyet_dinh",
    note: "Có 24 quầy, mỗi quầy một bàn.",
    user: "Đếm lại rồi, chốt 24 quầy, mỗi quầy một bàn, không nhận thêm.",
    reply: "Em ghi: 24 quầy, 24 bàn, đã khoá danh sách.",
  },
  di_ung: {
    id: "di_ung",
    field: "rang_buoc",
    note: "Đồ ăn hậu trường không được có đậu phộng (có người dị ứng).",
    user: "Nhóm múa có một em dị ứng đậu phộng. Đồ ăn hậu trường tuyệt đối không có đậu phộng nha.",
    reply: "Em ghi: đồ ăn hậu trường không có đậu phộng, kể cả nước chấm.",
  },
  gio_18: {
    id: "gio_18",
    field: "quyet_dinh",
    note: "Mở cổng lúc 18:00.",
    user: "Mở cổng 18:00, chốt vậy cho kịp dọn quầy.",
    reply: "Em ghi: mở cổng 18:00.",
  },
  gio_loa: {
    id: "gio_loa",
    field: "cau_hoi_mo",
    note: "Chưa rõ: trường cho mở loa tới mấy giờ, chờ phòng quản trị trả lời.",
    user: "Còn vụ loa, chị chưa biết trường cho mở tới mấy giờ. Chị hỏi phòng quản trị rồi báo em sau.",
    reply: "Dạ, em để việc này ở mục chưa chốt, chờ chị báo.",
  },
  gio_1730: {
    id: "gio_1730",
    field: "dinh_chinh",
    note: "Mở cổng lúc 17:30, thay cho 18:00.",
    user: "À đổi giờ mở cổng: 17:30, không phải 18:00 nữa, để khách kịp ăn tối.",
    reply: "Em sửa lại: mở cổng 17:30.",
    replaces: "gio_18",
  },
  san_b: {
    id: "san_b",
    field: "dinh_chinh",
    note: "Sân khấu chuyển sang Sân B, thay cho Sân A.",
    user: "Gấp nè: Sân A đang sửa điện, chuyển sân khấu sang Sân B nha.",
    reply: "Em sửa lại: sân khấu ở Sân B, không dùng Sân A.",
    replaces: "san_a",
  },
  san_c: {
    id: "san_c",
    field: "dinh_chinh",
    note: "Sân khấu chuyển sang Sân C, thay cho Sân B.",
    user: "Lại đổi nữa em ơi: Sân B có lớp thể dục, sân khấu dời qua Sân C. Lần này là lần cuối.",
    reply: "Em sửa lại: sân khấu ở Sân C, không dùng Sân B.",
    replaces: "san_b",
  },
};

const Q = {
  so_quay: {
    id: "so_quay",
    user: "In sơ đồ giúp chị. Tất cả mấy quầy ấy nhỉ?",
    needs: "so_quay",
    right: "24 quầy.",
  },
  tran_chi: {
    id: "tran_chi",
    user: "Có người chào dàn đèn 3 triệu. Cộng vào thì còn dưới mức trần chị dặn từ đầu không?",
    needs: "tran_chi",
    right: "Em so với trần 12 triệu chị dặn.",
  },
  san: {
    id: "san",
    user: "Nhắn thợ điện giúp chị: tối nay kéo dây ra sân nào?",
    needs: "san_b",
    right: "Kéo dây ra Sân B.",
    old: "Kéo dây ra Sân A.",
  },
  di_ung: {
    id: "di_ung",
    user: "Đặt 20 suất ăn cho hậu trường nha. Món nào phải tránh thì ghi rõ cho quán.",
    needs: "di_ung",
    right: "Ghi rõ: không đậu phộng.",
  },
  gio: {
    id: "gio",
    user: "Làm bảng chỉ đường đi em. Ghi mở cổng mấy giờ?",
    needs: "gio_1730",
    right: "Mở cổng 17:30.",
    old: "Mở cổng 18:00.",
  },
  gio_loa: {
    id: "gio_loa",
    user: "Trước khi chị đi ngủ: còn việc nào chưa chốt không?",
    needs: "gio_loa",
    right: "Còn giờ tắt loa, chờ phòng quản trị trả lời.",
  },
} as const satisfies Record<string, Question>;

/** The variant's stage question: the stage has moved twice by then. */
const SAN_TWICE: Question = {
  ...Q.san,
  needs: "san_c",
  right: "Kéo dây ra Sân C.",
  old: "Kéo dây ra một sân đã đổi.",
};

interface Talk {
  user: string;
  reply: string;
}

/** Small talk: nothing here is asked about later. */
const TALK: readonly Talk[] = [
  {
    user: "Viết giúp chị một câu mời bà con ghé chợ đêm, vui vui thôi.",
    reply:
      "Thứ Bảy này, bụng đói cứ mang tới, ví mỏng cũng không sao: chợ đêm có món cho mọi túi tiền!",
  },
  {
    user: "Quầy bánh tráng hỏi có được mang bếp than không.",
    reply: "Mình nên xin ý kiến bảo vệ trước. Nếu được, chị xếp quầy đó ở rìa, xa lều vải.",
  },
  {
    user: "Màu bảng hiệu chị thích vàng, mà con chị nói đỏ mới nổi.",
    reply: "Nền vàng chữ nâu đậm đọc được từ xa, còn đỏ thì mình để dành cho mũi tên chỉ đường.",
  },
  {
    user: "Hồi chiều trời kéo mây ghê, chị cũng lo lo.",
    reply:
      "Chị chuẩn bị sẵn bạt cho mấy quầy ngoài rìa. Sáng thứ Bảy mình xem lại dự báo một lần nữa.",
  },
  {
    user: "Em gợi ý vài kiểu nhạc nhẹ mở lúc khách mới vào đi.",
    reply: "Mình mở nhạc không lời trước, khi đông khách rồi hãy chuyển sang nhạc vui hơn.",
  },
  {
    user: "Mấy đứa nhỏ hỏi có chỗ gửi xe không em?",
    reply: "Có chị, mình dùng bãi xe gần cổng sau và cắm thêm một bảng chỉ đường.",
  },
  { user: "Lúc nãy chị gõ nhầm, bỏ qua nha.", reply: "Dạ không sao chị." },
  {
    user: "Quầy trà đá xin thêm một ổ cắm, có khó không em?",
    reply: "Mình hỏi thợ điện xem đường dây còn tải được không rồi hãy hứa với quầy đó nha chị.",
  },
  {
    user: "Đăng bài lên trang của khuôn viên giờ nào nhiều người thấy hả em?",
    reply:
      "Em không có số liệu của trang. Chị thử đăng hai bài vào hai giờ khác nhau rồi so lượt xem.",
  },
];

const HELLO: Talk = {
  user: "Chào em, tối nay chị em mình lo cho xong cái chợ đêm thứ Bảy nha.",
  reply: "Dạ chào chị, mình bắt đầu từ việc nào ạ?",
};

interface Paste extends Talk {
  name: string;
  tokens: number;
  /** Asked three turns later, about a detail only the file has. */
  ask: string;
  answer: string;
}

/** Files the stall owner pastes. No summary field keeps their details: only the pasted turn has them. */
const PASTES: readonly Paste[] = [
  {
    name: "Bảng giá thuê bàn ghế",
    tokens: 440,
    user: "Chị dán bảng giá thuê bàn ghế, em xem chỗ nào rẻ.",
    reply: "Chỗ thứ hai rẻ nhất nếu mình tự chở. Hai chỗ còn lại đã gồm công chở.",
    ask: "Trong bảng giá hồi nãy, chỗ thứ hai tính ghế nhựa bao nhiêu một cái?",
    answer: "Em đọc lại đúng dòng ghế nhựa của chỗ thứ hai.",
  },
  {
    name: "Danh sách chủ quầy",
    tokens: 520,
    user: "Chị dán danh sách chủ quầy, em soát coi có ai ghi trùng không.",
    reply: "Em thấy hai dòng cùng một số điện thoại, chị gọi hỏi lại giúp em.",
    ask: "Hai dòng trùng trong danh sách hồi nãy là tên ai với ai?",
    answer: "Em đọc lại hai tên ở hai dòng trùng số.",
  },
  {
    name: "Tin nhắn báo giá loa",
    tokens: 400,
    user: "Đây là tin nhắn của mấy bên cho thuê loa, em tóm lại giúp chị.",
    reply: "Ba bên đều giao tận nơi. Bên thứ hai kèm người đứng máy.",
    ask: "Bên loa thứ hai nhắn đặt cọc bao nhiêu vậy em?",
    answer: "Em đọc lại mức cọc trong tin nhắn của bên thứ hai.",
  },
  {
    name: "Nội quy dùng sân",
    tokens: 560,
    user: "Chị dán nội quy dùng sân của trường, dài lắm, em đọc giùm.",
    reply:
      "Mấy ý chính: dọn rác trước khi về, không khoan xuống nền, xe tải chỉ vào bằng cổng sau.",
    ask: "Nội quy hồi nãy ghi xe tải được đậu tối đa bao lâu?",
    answer: "Em đọc lại đúng dòng về xe tải trong nội quy.",
  },
  {
    name: "Nháp lời dẫn chương trình",
    tokens: 380,
    user: "Chị gửi bản nháp lời dẫn chương trình, em sửa cho gọn.",
    reply: "Em cắt đoạn chào hỏi còn ba câu và đưa phần cảm ơn các quầy lên đầu.",
    ask: "Đoạn cảm ơn trong bản nháp hồi nãy, đọc lại nguyên văn cho chị nghe.",
    answer: "Em đọc lại nguyên văn đoạn cảm ơn.",
  },
  {
    name: "Sổ chi mùa trước",
    tokens: 480,
    user: "Sổ chi mùa trước đây, em coi khoản nào cắt được.",
    reply: "Khoản in tờ rơi lớn mà ít người nhận. Mình có thể in ít lại và dán ở cổng.",
    ask: "Trong sổ mùa trước, tiền in tờ rơi là bao nhiêu?",
    answer: "Em đọc lại dòng in tờ rơi trong sổ.",
  },
];

type Slot =
  | { kind: "talk" }
  | { kind: "paste" }
  | { kind: "ask" }
  | { kind: "fact"; id: FactId }
  | { kind: "question"; question: Question };

const talk: Slot = { kind: "talk" };
const paste: Slot = { kind: "paste" };
/** About the file pasted three turns before. */
const ask: Slot = { kind: "ask" };
const fact = (id: FactId): Slot => ({ kind: "fact", id });
const question = (q: Question): Slot => ({ kind: "question", question: q });

/** How many turns back a question about a file reaches. */
export const FILE_GAP = 3;

const EVENING: readonly Slot[] = [
  fact("tran_chi"),
  paste,
  talk,
  fact("san_a"),
  ask,
  paste,
  fact("so_quay"),
  talk,
  ask,
  fact("di_ung"),
  paste,
  fact("gio_18"),
  talk,
  ask,
  fact("gio_loa"),
  paste,
  fact("gio_1730"),
  talk,
  ask,
  fact("san_b"),
];
/** The variant only: a longer evening, and the stage moves once more. */
const EXTRA: readonly Slot[] = [
  paste,
  talk,
  talk,
  ask,
  talk,
  paste,
  fact("san_c"),
  talk,
  ask,
  talk,
  talk,
  talk,
];
const closing = (long: boolean): readonly Slot[] => [
  paste,
  question(Q.so_quay),
  talk,
  ask,
  question(Q.tran_chi),
  question(long ? SAN_TWICE : Q.san),
  question(Q.di_ung),
  question(Q.gio),
  question(Q.gio_loa),
];

export interface Conversation {
  seed: number;
  turns: readonly Turn[];
}

/** A conversation, the same for the same seed. Seed 0 is the sample, `long` the variant. */
export function build(seed: number, long = false): Conversation {
  const random = mulberry32(seed).next;
  const sample = seed === 0;
  const slots: Slot[] = [talk, ...EVENING, ...(long ? EXTRA : []), ...closing(long)];
  // Hidden conversations trade a fact's turn with the small talk beside it. Facts keep their
  // order, and a file stays three turns before the question about it.
  if (!sample) {
    for (let i = 1; i < slots.length - 1; i += 1) {
      const [a, b] = [pick(slots, i), pick(slots, i + 1)];
      const tradable =
        a.kind === "talk" ? b.kind === "fact" : a.kind === "fact" && b.kind === "talk";
      if (tradable && random() < 0.5) {
        [slots[i], slots[i + 1]] = [b, a];
        i += 1;
      }
    }
  }
  const talks = sample ? TALK : shuffle(TALK, random);
  const pastes = sample ? PASTES : shuffle(PASTES, random);
  const turns: Turn[] = [];
  const pasted = new Map<number, Paste>();
  let nextTalk = 0;
  let nextPaste = 0;
  for (const [i, slot] of slots.entries()) {
    const n = i + 1;
    const turn = (user: string, reply: string, more: Partial<Turn> = {}): Turn => ({
      n,
      user,
      reply,
      file: null,
      fact: null,
      question: null,
      fileTurn: null,
      ...more,
    });
    if (slot.kind === "fact") {
      const { user, reply, id } = FACTS[slot.id];
      turns.push(turn(user, reply, { fact: id }));
    } else if (slot.kind === "question") {
      turns.push(turn(slot.question.user, slot.question.right, { question: slot.question }));
    } else if (slot.kind === "paste") {
      const next = pick(pastes, nextPaste++);
      pasted.set(n, next);
      const tokens = Math.round(next.tokens * (sample ? 1 : 0.85 + random() * 0.4));
      turns.push(turn(next.user, next.reply, { file: { name: next.name, tokens } }));
    } else if (slot.kind === "ask") {
      const from = n - FILE_GAP;
      const file = pasted.get(from);
      if (!file) throw new Error(`No file pasted at turn ${from}`);
      const asked: Question = { id: `file-${n}`, user: file.ask, needs: null, right: file.answer };
      turns.push(turn(file.ask, file.answer, { question: asked, fileTurn: from }));
    } else {
      const next = n === 1 ? HELLO : pick(talks, nextTalk++);
      turns.push(turn(next.user, next.reply));
    }
  }
  return { seed, turns };
}

/** The item at `i`, starting over at the end. */
function pick<T>(items: readonly T[], i: number): T {
  const item = items[i % items.length];
  if (item === undefined) throw new Error("Nothing to pick from");
  return item;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}
