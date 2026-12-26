/** The words every simulation level shares. A level's own copy adds to these, never repeats them. */

export const SIM_PAGE_VI = {
  scene: "Hiện trường",
  gradedOn: (where: string) => `Chấm trên ${where}. Sao 2 và sao 3 chỉ tính khi có sao 1.`,
} as const;

export const SIM_GRADE_VI = {
  heading: "Chấm sao",
  stars: (n: number) => `${n}/3 sao`,
  star: (n: number) => `Sao ${n}`,
  pass: "Đạt",
  fail: "Chưa đạt",
  needsS1: "Chỉ tính khi có sao 1.",
  metNeedsS1: "Điều kiện đã đạt, nhưng sao này chỉ tính khi có sao 1.",
  projector: "Chế độ chiếu: kết quả chỉ hiện trên màn này, không lưu sao và không lưu lần chấm.",
} as const;

export const SIM_HINTS_VI = {
  heading: "Gợi ý",
  lede: (star: number) => `Gợi ý cho sao ${star}, mở từng nấc khi bạn cần.`,
  done: "Lần chấm gần nhất đủ 3 sao: không cần gợi ý nữa.",
  open: (n: number) => `Mở gợi ý ${n}`,
  label: (n: number) => (n === 3 ? "Gợi ý 3 (lời giải mẫu)" : `Gợi ý ${n}`),
  variantPassed: "Bạn đã qua bài biến thể.",
} as const;

export const SIM_BACKSIDE_VI = {
  open: "Lật mặt sau",
  close: "Gập mặt sau",
  heading: "Mặt sau: ngoài đời thật",
} as const;
