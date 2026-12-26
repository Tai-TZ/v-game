import type { Fact } from "./schema";

/** A fact of one kind. */
export type FactOf<K extends Fact["kind"]> = Extract<Fact, { kind: K }>;

/** One passage of a ranked list: what a search pulled, or what Phễu and Kính lúp kept. */
export type Passage = FactOf<"retrieved">["items"][number];

/** The first fact of a kind among those a step reported. */
export const factOf = <K extends Fact["kind"]>(
  facts: readonly Fact[] | undefined,
  kind: K,
): FactOf<K> | undefined => facts?.find((fact): fact is FactOf<K> => fact.kind === kind);
