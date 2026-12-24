import { expect, it } from "vitest";
import { watchdog } from "./watchdog.js";

it("reports a worker that stands still, and leaves a busy one alone", () => {
  const stuck: string[] = [];
  let busy = 0;
  const check = watchdog({ busy: () => busy, frozen: () => 7 }, (name) => stuck.push(name), 3);
  for (let i = 0; i < 3; i++, busy++) check();
  expect(stuck).toEqual([]);
  check();
  expect(stuck).toEqual(["frozen"]);
});

it("starts counting again after progress", () => {
  const stuck: string[] = [];
  let steps = 0;
  const check = watchdog({ slow: () => steps }, (name) => stuck.push(name), 3);
  for (let i = 0; i < 9; i++) {
    if (i % 3 === 0) steps++;
    check();
  }
  expect(stuck).toEqual([]);
});
