import type { ReactNode } from "react";
import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";

import { FIRST_LEVEL } from "./firstLevel";
import { SectionHeading } from "./SectionHeading";

const LESSON_PLAN =
  "https://github.com/Tai-TZ/v-game/blob/main/docs/content/lesson-plan-library.md";

export function InstructorsSection() {
  return (
    <section id="giang-vien" className="scroll-mt-20 bg-subtle py-12 sm:py-16">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <SectionHeading title="Dành cho giảng viên">
          Dạy bằng chính một màn đang mở, không cần tài khoản và không phải cài đặt gì.
        </SectionHeading>
        <div className="space-y-6">
          <ul className="space-y-4">
            <Point>
              Thêm <span className="font-semibold whitespace-nowrap">?chieu=1</span> vào địa chỉ khu
              hoặc màn để bật chế độ máy chiếu: chữ to, một cột, quỹ riêng 40 lời gọi AI mỗi ngày.
            </Point>
            <Point>
              Ở màn lắp agent, cả lớp giơ tay đoán trước; kết quả được che tới khi bạn bấm “Mở kết
              quả”. Khi máy chủ còn ngủ, nút “Xem lượt đã ghi” chiếu ngay một lượt chạy thật.
            </Point>
            <Point>
              Giáo án 45 phút cho màn Thôi bịa điều luật: cả lớp đoán, chơi theo cặp, rồi tổng kết.
              Đây là bản nháp, chưa dạy thử.
            </Point>
          </ul>
          {/* `inline` keeps the link's text on the column edge when it wraps under the button. */}
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            <Link
              to={`${FIRST_LEVEL}?chieu=1`}
              prefetch="intent"
              className={buttonClass("secondary")}
            >
              Mở màn đầu tiên trên máy chiếu
            </Link>
            <a
              href={LESSON_PLAN}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass("inline")}
            >
              Đọc giáo án 45 phút<span className="sr-only"> (mở thẻ mới)</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

function Point({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-1 size-5 shrink-0 text-brand">
        <path
          d="m5 10.5 3 3 7-7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{children}</span>
    </li>
  );
}
