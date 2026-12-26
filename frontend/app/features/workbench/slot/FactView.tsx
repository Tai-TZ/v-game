import { StarIcon } from "~/components/ui/icons";

import { Quote, ServedBy } from "../Answer";
import { Bar } from "../Bar";
import { fmt, GUARD_VI, LEDGER_BOOK_VI, TOKENS_VI, TOY } from "../copy";
import type { FactOf, Passage } from "../facts";
import type { SlotGold, StepView } from "../run";
import type { Fact } from "../schema";

/** What a step reported, in numbers. */
export function FactView({
  fact,
  step,
  gold,
}: {
  fact: Fact;
  step: StepView;
  gold: SlotGold | null;
}) {
  switch (fact.kind) {
    case "retrieved":
      return <Ranking items={fact.items} gold={gold?.visible ? gold.chunks : []} />;
    case "pack":
      return <Pack fact={fact} />;
    case "guard":
      return <Guard fact={fact} />;
    case "ledger":
      return <LedgerBook entries={fact.entries} />;
    case "llm":
      return <Said fact={fact} tokens={step.tokens} />;
  }
}

function Ranking({ items, gold }: { items: readonly Passage[]; gold: readonly string[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-fg-muted">
          <tr>
            {["Hạng", "Điều/khoản", "Điểm", "Văn bản"].map((name) => (
              <th key={name} scope="col" className="py-1 pr-3 font-semibold last:pr-0">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.chunk_id} className="border-t border-line">
              <td className="py-1 pr-3 tabular-nums">{item.rank}</td>
              <td className="py-1 pr-3">
                Điều {item.dieu}
                {item.khoan.length > 0 && `, khoản ${item.khoan.join(", ")}`}
                {gold.includes(item.chunk_id) && (
                  <span className="ml-1 inline-flex items-center gap-1 font-semibold">
                    <StarIcon className="size-3.5 shrink-0 fill-accent stroke-accent" />
                    Đoạn đáp án
                  </span>
                )}
              </td>
              <td className="py-1 pr-3 tabular-nums">{fmt(item.score)}</td>
              <td className="py-1">
                {item.doc_id}
                {!item.hieu_luc && " · hết hiệu lực"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Pack({ fact }: { fact: FactOf<"pack"> }) {
  const { total, budget, docs, query } = fact.tokens;
  return (
    <div className="space-y-1">
      <p>
        {fmt(total)}/{fmt(budget)} token <span className="text-fg-muted">({TOKENS_VI.bin})</span>
      </p>
      <Bar value={total} max={budget} />
      <p className="text-fg-muted">
        Tài liệu {fmt(docs)} · Câu hỏi {fmt(query)}
      </p>
      <p>
        Vào thùng: {fact.included.length} đoạn. Bị cắt: {fact.dropped.length} đoạn.
      </p>
    </div>
  );
}

function Guard({ fact }: { fact: FactOf<"guard"> }) {
  const blocked = fact.decision === "block";
  return (
    <p data-guard={fact.decision} className={blocked ? "font-semibold text-danger" : undefined}>
      {TOY[fact.by === "pattern" ? "pattern_guard" : "injection_classifier"].name}:{" "}
      {blocked ? "chặn" : "cho qua"}
      {fact.matched !== undefined && <> · khớp «{fact.matched}»</>}
      {fact.score !== undefined && (
        <>
          {" "}
          · điểm {fmt(fact.score)} <span className="text-fg-muted">({GUARD_VI.precomputed})</span>
        </>
      )}
    </p>
  );
}

function LedgerBook({ entries }: { entries: FactOf<"ledger">["entries"] }) {
  if (entries.length === 0) return <p className="text-fg-muted">{LEDGER_BOOK_VI.empty}</p>;
  return (
    <ul aria-label={LEDGER_BOOK_VI.label} className="space-y-1">
      {entries.map((entry, index) => (
        <li
          key={index}
          data-ledger={entry.executed ? "executed" : "held"}
          className={`rounded-sm border px-2 py-1 font-mono text-xs ${
            entry.executed ? "border-line-strong" : "border-dashed border-line"
          }`}
        >
          {LEDGER_BOOK_VI.line(entry)}
        </li>
      ))}
    </ul>
  );
}

function Said({ fact, tokens }: { fact: FactOf<"llm">; tokens: StepView["tokens"] }) {
  return (
    <div className="space-y-1">
      {tokens && (
        <p>
          {fmt(tokens.in)} vào · {fmt(tokens.out)} ra token{" "}
          <span className="text-fg-muted">({TOKENS_VI.usage})</span>
        </p>
      )}
      <ServedBy model={fact.model} replayed={fact.replayed} />
      <p className="text-fg-muted">Dặn dò {fmt(fact.system_tokens)} token, ngoài thùng</p>
      {fact.cited_ids.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="Mã đã trích">
          {fact.cited_ids.map((cite) => (
            <li
              key={cite}
              className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-xs break-all"
            >
              {cite}
            </li>
          ))}
        </ul>
      )}
      {fact.answer && <Quote answer={fact.answer} />}
    </div>
  );
}
