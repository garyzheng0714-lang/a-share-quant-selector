import assert from "node:assert/strict";
import test from "node:test";
import { market } from "../src/lib/trend.ts";

const sessions = Array.from({ length: 21 }, (_, i) => String(i));

test("活跃市值连续等于均线时不放行", () => {
  const closes = new Map(sessions.map((day) => [day, 41690.1]));
  const result = market({ sessions }, closes);
  assert.equal(result.active, false);
  assert.equal(result.weak, true);
  assert.equal(result.ma, 41690.1);
});

test("一万分之一的差异仍参与比较，缺日不补值", () => {
  const closes = new Map(sessions.map((day) => [day, 41690.1]));
  closes.set("1", 41690.0999);
  assert.equal(market({ sessions }, closes).active, true);
  closes.set("1", 41690.1001);
  assert.equal(market({ sessions }, closes).active, false);
  closes.delete("1");
  assert.equal(market({ sessions }, closes).active, null);
});
