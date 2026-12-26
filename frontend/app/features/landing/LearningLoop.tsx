import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";

import { SectionHeading } from "./SectionHeading";

// What the workbench does today: the guess slip, the run with its blocks lit as they work, the
// "Vì sao" menu and the trace, and the card that compares the last two scored runs.
const STEPS: readonly { title: string; body: string }[] = [
  {
    title: "Đoán",
    body: "Trước khi bấm chạy, bạn đoán agent sẽ đúng mấy câu và sai ở đâu.",
  },
  {
    title: "Chạy",
    body: "Agent bạn lắp trả lời từng câu hỏi của NPC. Khối nào đang chạy thì sáng lên.",
  },
  {
    title: "Giải thích",
    body: "Đặt phiếu đoán cạnh kết quả, chọn lý do một câu bị sai, rồi lần theo dấu vết tới đúng bước gây lỗi.",
  },
  {
    title: "Đổi một thứ, chạy lại",
    body: "Từ lượt chấm sao thứ hai, thẻ “So với lượt trước” cho biết bạn vừa đổi gì và câu nào đổi kết quả.",
  },
];

export function LearningLoop() {
  return (
    <section id="cach-hoc" className="scroll-mt-20 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading title="Mỗi lần chạy là một thí nghiệm nhỏ">
          Ở các màn lắp agent, bạn đặt giả thuyết, chạy để kiểm chứng, rồi tự giải thích điều vừa
          thấy.
        </SectionHeading>

        <ol className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step.title} className="space-y-2 vg-card p-4">
              <p className="text-sm font-bold text-brand tabular-nums">Bước {index + 1}</p>
              <h3 className="text-lg font-semibold">{step.title}</h3>
              <p className="text-fg-muted">{step.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-10 max-w-prose space-y-3 text-fg-muted">
          <p>
            Các màn lắp agent có giới hạn lời gọi AI mỗi ngày. Các màn mô phỏng chạy ngay trong
            trình duyệt và không tốn lời gọi nào, nên bạn chỉnh lại bao nhiêu lần cũng được.
          </p>
          <p>
            Sổ ôn giữ số sao, bài khởi động, nguyên lý đã gặp và ngày chơi gần nhất của từng màn,
            chỉ trên trình duyệt này.
          </p>
          <Link to="/play/so-on" prefetch="intent" className={buttonClass("inline")}>
            Mở sổ ôn
          </Link>
        </div>
      </div>
    </section>
  );
}
