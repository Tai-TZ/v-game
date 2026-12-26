import {
  domain,
  isAllowed,
  isLocked,
  isOptional,
  nodeIds,
  paramNames,
  promptType,
  type Env,
} from "../bench";
import type { BlockType } from "../schema";

export const slotId = (env: Env, type: BlockType) => `slot-${nodeIds(env.level)[type]}`;

// Never an unchecked radio: one arrow key there would silently change the value. Never a glossary
// word either: the toy's name in the slot's head is a button, and it is not what a lesson points at.
const CONTROL =
  ':is(input:not([type="radio"]), input:checked, select, button):not([disabled], [data-term])';

/**
 * Focus targets of §9, best first: the knob named by `param` (absent when the slot is detached
 * or the knob is fixed at this level), then the slot's first control (the attach switch of a
 * detached slot).
 */
export function slotTargets(
  env: Env,
  type: BlockType,
  param?: string,
  phrase?: string | null,
): string[] {
  const slot = `#${slotId(env, type)}`;
  return [
    // A chip of the net's tray: the phrase that blocked a customer, found by its text.
    ...(phrase ? [`${slot} [data-phrase="${phrase.replace(/["\\]/g, "\\$&")}"]`] : []),
    ...(param ? [`${slot} [data-param="${param}"] ${CONTROL}`] : []),
    `${slot} ${CONTROL}`,
  ];
}

/** Slots that can be focused from a diagnosis: shown, unlocked and with a control. */
export function hasControls(env: Env, type: BlockType): boolean {
  if (!isAllowed(env.level, type) || isLocked(env.level, type)) return false;
  if (isOptional(type) || type === promptType(env)) return true;
  return paramNames(env.blocks, type).some((name) => domain(env, type, name)?.kind !== "fixed");
}
