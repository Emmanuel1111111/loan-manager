import { describe, expect, it } from "vitest";
import { shiftStep, STEP_ORDER, type Step } from "@/components/plms/market-women-state";

// The form used to do arithmetic on the Step union and cast the result back, which silently
// allowed an out-of-range step through. These assert the clamping the cast used to hide.
describe("market women form steps", () => {
  it("moves forwards and backwards one step at a time", () => {
    expect(shiftStep(1, 1)).toBe(2);
    expect(shiftStep(3, 1)).toBe(4);
    expect(shiftStep(6, -1)).toBe(5);
    expect(shiftStep(2, -1)).toBe(1);
  });

  it("clamps at both ends instead of leaving the range", () => {
    expect(shiftStep(1, -1)).toBe(1);
    expect(shiftStep(6, 1)).toBe(6);
  });

  it("never leaves the declared range from any step", () => {
    for (const step of STEP_ORDER)
      for (const delta of [1, -1] as const) expect(STEP_ORDER).toContain(shiftStep(step, delta));
  });

  it("walks the whole form and back", () => {
    let step: Step = 1;
    for (let i = 0; i < 5; i++) step = shiftStep(step, 1);
    expect(step).toBe(6);
    for (let i = 0; i < 5; i++) step = shiftStep(step, -1);
    expect(step).toBe(1);
  });
});
