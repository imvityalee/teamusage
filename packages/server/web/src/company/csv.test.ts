import { describe, expect, test } from "vitest";
import { BOM, csvCell, csvText } from "./csv.js";

describe("one cell", () => {
  test("plain text, a number and nothing are written as they are", () => {
    expect([csvCell("Aibek"), csvCell("Мобильная разработка"), csvCell(0), csvCell(12_345), csvCell(-3), csvCell(null)]).toEqual(["Aibek", "Мобильная разработка", "0", "12345", "-3", ""]);
  });

  test("a comma, a quote or a line break puts the cell in quotes and doubles its quotes", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell("a\r\nb")).toBe('"a\r\nb"');
  });

  test.each(["=1+1", "+1", "-1", "@SUM(A1)", "\t=1", "\r=1"])("a text that starts with %j is made harmless by an apostrophe in front", (text) => {
    const written = csvCell(text);
    expect(written.replace(/^"/, "").startsWith("'")).toBe(true);
    expect(written).toContain(text);
  });

  test("the harmless mark and the quotes work together", () => {
    expect(csvCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
  });

  test("the separator decides what is quoted: with a semicolon a comma stays as it is and a semicolon is quoted", () => {
    expect([csvCell("a;b", ";"), csvCell("a,b", ";"), csvCell('say "hi"', ";"), csvCell("a\nb", ";")]).toEqual(['"a;b"', "a,b", '"say ""hi"""', '"a\nb"']);
    expect(csvCell("a;b", ",")).toBe("a;b");
  });

  test("a text with a formula character inside, or after a space, is left alone", () => {
    expect([csvCell("a=b"), csvCell(" =b"), csvCell("e-mail")]).toEqual(["a=b", " =b", "e-mail"]);
  });
});

test("a file starts with a byte-order mark and every row ends with a carriage return and a line feed", () => {
  expect(BOM).toBe("\uFEFF");
  expect(csvText([["a", "b"], [], ["c", 1]], ",")).toBe("\uFEFFa,b\r\n\r\nc,1\r\n");
  expect(csvText([["a", "b;c"], [], ["d", 1]], ";")).toBe('\uFEFFa;"b;c"\r\n\r\nd;1\r\n');
});
