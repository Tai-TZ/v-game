import { bold } from "./rich";

/** The model that answered, and whether its answer came from the store of past runs. */
export function ServedBy({ model, replayed }: { model: string; replayed: boolean }) {
  return (
    <p data-case-model={model}>
      Model <code className="font-mono text-xs">{model}</code>
      {replayed && (
        <span className="ml-2 rounded-sm border border-line px-1.5 py-0.5 text-xs">
          Kết quả đã lưu
        </span>
      )}
    </p>
  );
}

/** What it said, line for line. */
export function Quote({ answer }: { answer: string }) {
  return (
    <blockquote className="border-l-2 border-line-strong pl-3 whitespace-pre-line">
      {bold(answer)}
    </blockquote>
  );
}
