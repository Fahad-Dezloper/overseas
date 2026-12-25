import { describe, expect, it } from "vitest";
import { dragged, eased, nearest, resisted, STEP, turn } from "./wheel";

describe("token wheel", () => {
  it("measures a turn the short way, also across 180 degrees", () => {
    expect(turn(10, 30)).toBe(20);
    expect(turn(175, -175)).toBe(10);
    expect(turn(-175, 175)).toBe(-10);
  });
  it("moves one token per step, against the drag", () => {
    expect(dragged(2, -STEP)).toBe(3);
    expect(dragged(2, STEP)).toBe(1);
  });
  it("rests on a real token, never past the ends", () => {
    expect(nearest(1.4, 5)).toBe(1);
    expect(nearest(1.6, 5)).toBe(2);
    expect(nearest(-3, 5)).toBe(0);
    expect(nearest(9, 5)).toBe(4);
    expect(nearest(1, 0)).toBe(0);
  });
  it("gets heavy past the ends only", () => {
    expect(resisted(2.5, 5)).toBe(2.5);
    expect(resisted(-1, 5)).toBeCloseTo(-0.3);
    expect(resisted(5, 5)).toBeCloseTo(4.3);
  });
  it("comes to rest exactly on the target", () => {
    let p = 0;
    for (let i = 0; i < 60; i++) p = eased(p, 1, 16);
    expect(p).toBe(1);
  });
});
