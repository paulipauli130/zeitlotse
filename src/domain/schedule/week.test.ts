import { expect, it } from "vitest";
import { splitWeek } from "./week";

it("spreads the week evenly and loses no minute", () => {
  expect(splitWeek(2400, [1, 2, 3, 4, 5])).toEqual([480, 480, 480, 480, 480, 0, 0]);
  expect(splitWeek(2310, [5, 4, 3, 2, 1])).toEqual([462, 462, 462, 462, 462, 0, 0]);
  expect(splitWeek(1200, [1, 3, 6, 7, 7, 2, 4])).toEqual([200, 200, 200, 200, 0, 200, 200]);
  expect(splitWeek(1000, [2, 4, 6])).toEqual([0, 334, 0, 333, 0, 333, 0]);
  expect(splitWeek(2400, [])).toEqual([0, 0, 0, 0, 0, 0, 0]);
});
