import { expect, test } from "vitest";
import { splitLines } from "./log-lines.js";

async function* inChunks(chunks: string[]): AsyncGenerator<string> {
  yield* chunks;
}
async function lines(chunks: string[], maxChars = 100): Promise<string[]> {
  const found: string[] = [];
  for await (const line of splitLines(inChunks(chunks), maxChars)) found.push(line);
  return found;
}

test("a text is split at its line ends, wherever the chunks break", async () => {
  expect(await lines(["one\ntwo\nthree\n"])).toEqual(["one", "two", "three"]);
  expect(await lines(["on", "e\ntw", "o", "\n", "three\n"])).toEqual(["one", "two", "three"]);
  expect(await lines(["one\n", "\n", "two\n\n"])).toEqual(["one", "", "two", ""]);
});

test("a last line without a line end is given; an empty text has no line", async () => {
  expect(await lines(["one\ntw", "o"])).toEqual(["one", "two"]);
  expect(await lines([])).toEqual([]);
  expect(await lines([""])).toEqual([]);
});

test("a line longer than the limit is left out whole, in one chunk or in many, and the next line starts clean", async () => {
  expect(await lines(["12345\n123456\n1234\n"], 5)).toEqual(["12345", "1234"]);
  expect(await lines(["123", "456", "789\nab", "c\n"], 5)).toEqual(["abc"]);
  expect(await lines(["123456", "\nabc"], 5)).toEqual(["abc"]);
  expect(await lines(["abc\n123", "456"], 5)).toEqual(["abc"]);
  expect(await lines(["1234", "5\n", "12345", "6\n", "x\n"], 5)).toEqual(["12345", "x"]);
  expect(await lines(["12345", "\nx\n"], 5)).toEqual(["12345", "x"]);
});

test("each line left out is told, once, at the end of the text too", async () => {
  const tooLong = async (chunks: string[]) => {
    let told = 0;
    for await (const _line of splitLines(inChunks(chunks), 5, () => told++)) void _line;
    return told;
  };
  expect(await tooLong(["12345\n1234\n"])).toBe(0);
  expect(await tooLong(["123456\n1234\n1234567\n"])).toBe(2);
  expect(await tooLong(["123", "456", "789\nab", "c\n"])).toBe(1);
  expect(await tooLong(["abc\n123", "456"])).toBe(1);
  expect(await tooLong(["abc\n123456"])).toBe(1);
});
