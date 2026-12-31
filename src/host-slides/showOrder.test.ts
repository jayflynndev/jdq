import { describe, expect, it } from "vitest";
import { mockHostSlideDecks } from "./mockDecks";
import { buildHostSlideSequence } from "./slides";
import { getDefaultShowOrder, moveHostShowBlock, resolveHostShowOrder } from "./showOrder";

describe("custom show order", () => {
  it("keeps moved blocks and disabled settings through resolution and presenter playback", () => {
    const deck = structuredClone(mockHostSlideDecks[0]);
    const defaults = getDefaultShowOrder(deck.quizType, deck.rounds.length);
    const end = defaults.find((block) => block.id === "quiz-end")!;
    deck.showOrder = moveHostShowBlock(defaults, end.id, 0).map((block) => ({
      ...block, enabled: block.id === end.id || block.id === "title-slide",
    }));
    expect(resolveHostShowOrder(deck)).toEqual(deck.showOrder);
    expect(buildHostSlideSequence(deck).map((slide) => slide.id)).toEqual([
      "quiz-end", "title-slide",
    ]);
    expect(defaults.at(-1)).toEqual(end);
  });

  it("backfills older decks without changing the relative order of saved blocks", () => {
    const deck = structuredClone(mockHostSlideDecks[0]);
    const defaults = getDefaultShowOrder(deck.quizType, deck.rounds.length);
    deck.showOrder = moveHostShowBlock(defaults, "quiz-end", 0).filter(
      (block) => block.type !== "pre_break" && block.type !== "break_countdown",
    );
    const savedIds = deck.showOrder.map((block) => block.id);
    const resolved = resolveHostShowOrder(deck);
    expect(resolved.filter((block) => savedIds.includes(block.id))).toEqual(deck.showOrder);
    expect(new Set(resolved.map((block) => block.id)).size).toBe(defaults.length);
    expect(resolveHostShowOrder({ ...deck, showOrder: resolved })).toEqual(resolved);
  });

  it("moves in either direction and ignores invalid destinations", () => {
    const order = getDefaultShowOrder("thursday");
    const moved = moveHostShowBlock(order, order[0].id, order.length - 1);
    expect(moved.at(-1)).toEqual(order[0]);
    expect(moveHostShowBlock(moved, order[0].id, 0)).toEqual(order);
    expect(moveHostShowBlock(order, "missing", 0)).toBe(order);
    expect(moveHostShowBlock(order, order[0].id, -1)).toBe(order);
    expect(moveHostShowBlock(order, order[0].id, order.length)).toBe(order);
  });
});
