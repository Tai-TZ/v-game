/**
 * The twenty tasks of Ghi ray (model-routing.md §4), written for the simulation: how big a model
 * each needs, what it has to look up, and what a small model guesses when it switches. Pure data
 * plus a seeded shuffle; no model is asked anywhere.
 */

import { mulberry32 } from "../ops/rng";
import { SAMPLE_SEED, type Ray, type Size } from "./config";

/** What the lookup tools open. */
export type Book = "so_don" | "giam_gia" | "phi_giao";

export interface Look {
  book: Book;
  /** What it says. */
  found: string;
}

export interface Task {
  id: string;
  /** Its kind, by the track made for it. */
  ray: Ray;
  /** The request, as the stall's owner typed it. */
  text: string;
  /** What came attached, in tokens. */
  attached: number;
  /** Length of a full answer, in tokens. */
  answer: number;
  /** The smallest model up to it. */
  needs: Size;
  /** What it has to look up, one call each. */
  looks: readonly Look[];
  /** The track a small model picks for it, and how sure it is (percent). */
  guess: { ray: Ray; sure: number };
  /** What a right answer says. */
  right: string;
}

const TASKS: readonly Task[] = [
  {
    id: "mo_cua",
    ray: "phan_loai",
    text: "Phân loại tin này: hỏi giờ mở cửa hay đặt món?",
    attached: 40,
    answer: 12,
    needs: "nho",
    looks: [],
    guess: { ray: "phan_loai", sure: 97 },
    right: "Hỏi giờ mở cửa.",
  },
  {
    id: "loai_tin",
    ray: "phan_loai",
    text: "Tin của khách dưới đây thuộc loại nào: đổi món, huỷ hay khiếu nại?",
    attached: 70,
    answer: 12,
    needs: "nho",
    looks: [],
    guess: { ray: "phan_loai", sure: 95 },
    right: "Đổi món.",
  },
  {
    id: "khen_che",
    ray: "phan_loai",
    text: "Khách viết “tính ra cũng đáng tiền”. Câu này khen hay chê?",
    attached: 0,
    answer: 12,
    needs: "nho",
    looks: [],
    guess: { ray: "phan_loai", sure: 86 },
    right: "Khen.",
  },
  {
    id: "gap",
    ray: "phan_loai",
    text: "Gắn nhãn gấp hay không gấp cho tin nhắn dưới đây.",
    attached: 60,
    answer: 10,
    needs: "nho",
    looks: [],
    guess: { ray: "phan_loai", sure: 96 },
    right: "Gấp.",
  },
  {
    id: "ngon_ngu",
    ray: "phan_loai",
    text: "Thư này viết bằng tiếng Anh hay tiếng Hàn?",
    attached: 160,
    answer: 10,
    needs: "nho",
    looks: [],
    guess: { ray: "phan_loai", sure: 92 },
    right: "Tiếng Hàn.",
  },
  {
    id: "quang_cao",
    ray: "phan_loai",
    text: "Thư dài hai trang dưới đây là thư mời hợp tác hay quảng cáo?",
    attached: 700,
    answer: 12,
    needs: "nho",
    looks: [],
    guess: { ray: "tom_tat", sure: 88 },
    right: "Quảng cáo.",
  },
  {
    id: "gop_y",
    ray: "tom_tat",
    text: "Tóm tắt 12 lời góp ý của tối thứ Bảy thành ba dòng.",
    attached: 620,
    answer: 110,
    needs: "nho",
    looks: [],
    guess: { ray: "tom_tat", sure: 97 },
    right: "Ba dòng, mỗi dòng một ý được nhắc nhiều.",
  },
  {
    id: "doc_loa",
    ray: "tom_tat",
    text: "Ý chính của thông báo này là gì? Cô cần đọc loa ngay.",
    attached: 420,
    answer: 80,
    needs: "nho",
    looks: [],
    guess: { ray: "tom_tat", sure: 93 },
    right: "Một câu đủ giờ, đủ nơi, đọc lên là hiểu.",
  },
  {
    id: "gach_dong",
    ray: "tom_tat",
    text: "Viết gọn thư của ban quản lý thành năm gạch đầu dòng.",
    attached: 900,
    answer: 150,
    needs: "nho",
    looks: [],
    guess: { ray: "tom_tat", sure: 90 },
    right: "Năm gạch đầu dòng, mỗi dòng một việc ban quản lý nhờ.",
  },
  {
    id: "ca_thang",
    ray: "tom_tat",
    text: "Tóm tắt 60 lời góp ý của cả tháng, gom theo món và giữ đúng số lần được nhắc.",
    attached: 1800,
    answer: 280,
    needs: "vua",
    looks: [],
    guess: { ray: "tom_tat", sure: 94 },
    right: "Danh sách theo món, mỗi món kèm đúng số lần được nhắc.",
  },
  {
    id: "bien_ban",
    ray: "tom_tat",
    text: "Rút biên bản họp hai tiếng còn nửa trang, không sót ai nhận việc gì.",
    attached: 2100,
    answer: 300,
    needs: "vua",
    looks: [],
    guess: { ray: "tom_tat", sure: 89 },
    right: "Nửa trang: các quyết định, rồi ai nhận việc gì.",
  },
  {
    id: "hoan_118",
    ray: "tra_tinh",
    text: "Khách huỷ đơn 118. Tính giúp cô phải hoàn bao nhiêu.",
    attached: 0,
    answer: 70,
    needs: "nho",
    looks: [
      {
        book: "so_don",
        found: "đơn 118 đã trả 240.000 đồng, huỷ sau giờ giao nên được hoàn một nửa",
      },
    ],
    guess: { ray: "tra_tinh", sure: 95 },
    right: "Hoàn 120.000 đồng.",
  },
  {
    id: "hoan_124",
    ray: "tra_tinh",
    text: "Phân loại giúp cô đơn 124: được hoàn hết hay hoàn một nửa?",
    attached: 0,
    answer: 50,
    needs: "nho",
    looks: [{ book: "so_don", found: "đơn 124 huỷ trước giờ giao 2 tiếng nên được hoàn hết" }],
    guess: { ray: "tra_tinh", sure: 82 },
    right: "Hoàn hết.",
  },
  {
    id: "doc_soi",
    ray: "tra_tinh",
    text: "8 phần chè 25.000 đồng cho khách quen, giao ra Dốc Sỏi thì hết bao nhiêu?",
    attached: 0,
    answer: 110,
    needs: "vua",
    looks: [
      { book: "giam_gia", found: "khách quen được giảm 10%" },
      { book: "phi_giao", found: "giao ra Dốc Sỏi 15.000 đồng" },
    ],
    guess: { ray: "tra_tinh", sure: 93 },
    right: "195.000 đồng: 200.000 tiền chè, giảm 10% còn 180.000, thêm 15.000 tiền giao.",
  },
  {
    id: "tre_140",
    ray: "tra_tinh",
    text: "Đơn 140 giao trễ, cô phải bớt cho khách mấy phần trăm?",
    attached: 0,
    answer: 80,
    needs: "vua",
    looks: [
      { book: "so_don", found: "đơn 140 hẹn 18:00, giao lúc 18:50" },
      { book: "giam_gia", found: "giao trễ trên 45 phút thì bớt 20%" },
    ],
    guess: { ray: "tra_tinh", sure: 81 },
    right: "Bớt 20%: đơn giao trễ 50 phút.",
  },
  {
    id: "ba_don",
    ray: "tra_tinh",
    text: "Cộng đơn 151, 152 và 153 để cô thu một lần.",
    attached: 0,
    answer: 60,
    needs: "nho",
    looks: [
      {
        book: "so_don",
        found: "ba đơn 151, 152, 153 là 85.000, 120.000 và 95.000 đồng",
      },
    ],
    guess: { ray: "tra_tinh", sure: 88 },
    right: "Thu 300.000 đồng.",
  },
  {
    id: "hop_dong",
    ray: "con_lai",
    text: "So hợp đồng thuê quầy cũ với bản mới: điều nào bất lợi cho cô, vì sao?",
    attached: 1500,
    answer: 320,
    needs: "lon",
    looks: [],
    guess: { ray: "tom_tat", sure: 55 },
    right: "Từng điều bất lợi, kèm lý do và chỗ khác với bản cũ.",
  },
  {
    id: "bao_gia",
    ray: "con_lai",
    text: "Tóm tắt ba báo giá thuê lều rồi chọn giúp cô cái lợi nhất cho cả mùa.",
    attached: 900,
    answer: 260,
    needs: "lon",
    looks: [],
    guess: { ray: "tom_tat", sure: 74 },
    right: "Một báo giá được chọn, kèm lý do so với hai cái kia.",
  },
  {
    id: "hai_lan",
    ray: "con_lai",
    text: "Khách kêu đơn 160 bị tính tiền hai lần. Dò lại rồi soạn thư trả lời giúp cô.",
    attached: 0,
    answer: 260,
    needs: "lon",
    looks: [
      {
        book: "so_don",
        found: "đơn 160 bị thu hai lần lúc 19:02, hôm sau đã tự hoàn một lần",
      },
    ],
    guess: { ray: "tra_tinh", sure: 68 },
    right: "Thư xin lỗi, nói rõ lần thu thừa lúc 19:02 đã được hoàn vào hôm sau.",
  },
  {
    id: "tuan_mua",
    ray: "con_lai",
    text: "Lên thực đơn cho tuần mưa, cân giữa món nóng, giá nhập và số khách mỗi tối.",
    attached: 500,
    answer: 300,
    needs: "lon",
    looks: [],
    guess: { ray: "tra_tinh", sure: 52 },
    right: "Thực đơn cho từng tối, kèm lý do chọn món.",
  },
];

/** How many there are: the variant's shelf. */
export const ALL_TASKS = TASKS.length;

/** The sample's tasks in the order they come in: the story's order first. */
const SAMPLE_IDS = [
  "hoan_118",
  "mo_cua",
  "gop_y",
  "khen_che",
  "doc_soi",
  "doc_loa",
  "loai_tin",
  "hop_dong",
  "hoan_124",
  "gach_dong",
  "gap",
  "hai_lan",
];

/** Tasks of each kind on a hidden shelf, twelve in all like the sample. */
const SHARE: Readonly<Record<Ray, number>> = { phan_loai: 4, tom_tat: 3, tra_tinh: 3, con_lai: 2 };
export const TASKS_PER_SHELF = SAMPLE_IDS.length;

/**
 * A shelf of tasks, the same for the same seed. Seed 0 is the sample. Any other seed draws its
 * own share of each kind in its own order, and resizes what is attached and what is written (85
 * to 125 %). `all` is the variant: every task there is.
 */
export function build(seed: number, all = false): readonly Task[] {
  if (seed === SAMPLE_SEED)
    return SAMPLE_IDS.flatMap((id) => TASKS.filter((task) => task.id === id));
  const random = mulberry32(seed).next;
  const drawn = TASKS.map((task) => ({ task, at: random() }))
    .sort((a, b) => a.at - b.at)
    .map(({ task }) => task);
  const taken = all
    ? drawn
    : drawn.filter(
        (task, i) => drawn.slice(0, i).filter((t) => t.ray === task.ray).length < SHARE[task.ray],
      );
  return taken.map((task) => {
    const factor = 0.85 + random() * 0.4;
    return {
      ...task,
      attached: Math.round(task.attached * factor),
      answer: Math.round(task.answer * factor),
    };
  });
}
