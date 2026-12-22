/** Works out a sum such as 12+3×4. Written by hand because running typed text as code is not safe. */
export function calculate(sum: string): string {
  const tokens = sum.replace(/\s/g, "").match(/\d+\.?\d*|\.\d+|[-+×÷%]/g);
  if (!tokens) return "0";
  const values: number[] = [];
  const signs: string[] = [];
  const settle = () => {
    const b = values.pop()!;
    const a = values.pop()!;
    const s = signs.pop()!;
    values.push(s === "+" ? a + b : s === "-" ? a - b : s === "×" ? a * b : a / b);
  };
  const rank = (s: string) => (s === "+" || s === "-" ? 1 : 2);
  let expectNumber = true;
  let negative = false;
  for (const t of tokens) {
    if (/^[\d.]/.test(t)) {
      values.push((negative ? -1 : 1) * Number(t));
      negative = false;
      expectNumber = false;
    } else if (t === "%") {
      if (expectNumber) return "Error";
      values.push(values.pop()! / 100);
    } else if (expectNumber) {
      if (t !== "-") return "Error";
      negative = !negative;
    } else {
      while (signs.length && rank(signs.at(-1)!) >= rank(t)) settle();
      signs.push(t);
      expectNumber = true;
    }
  }
  if (expectNumber) return "Error";
  while (signs.length) settle();
  const result = values[0]!;
  return Number.isFinite(result) ? String(Number(result.toPrecision(12))) : "Error";
}
