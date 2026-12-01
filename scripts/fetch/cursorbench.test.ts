import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchCursorBench } from "./cursorbench.js";
import { parseCursorBench } from "../parse/cursorbench.js";

const fetchedAt = "2026-12-01T00:00:00Z";
const table = `<table><thead><tr><th></th><th>Model</th><th>Score</th><th>CostCost / task</th><th>TokensTokens / task</th><th>StepsSteps / task</th></tr></thead><tbody>
<tr><td>1</td><td>Opus 5.5 Max</td><td>58.1%</td><td>$11.88</td><td>213,070</td><td>144</td></tr>
<tr><td>2</td><td>Opus 5.5 High</td><td>54.5%</td><td>$3.87</td><td>56,162</td><td>64</td></tr>
<tr><td>3</td><td>Composer 2.5</td><td>0%</td><td>N/A</td><td>0</td><td>0</td></tr>
</tbody></table>`;
const methodology = "<p>Avg cost / task is computed by applying each model's published per-million-token pricing to the tokens it used on each task.</p>";
const changelog = `<section aria-labelledby="cursorbench-changelog"><h2>Changelog</h2>
<section><h3><time datetime="2026-11-25">Nov 25, 2026</time></h3><h4>Reporting</h4><ul><li>Updated CursorBench 4.1 pricing for Sonnet 5.5.</li></ul></section>
<section><h3><time datetime="2026-11-18">Nov 18, 2026</time></h3><h4>Tasks</h4><ul><li>CursorBench 4.1<ul><li>Modified instruction following problems.</li></ul></li></ul></section>
<section><h3><time datetime="2026-09-10">Sep 10, 2026</time></h3><h4>Tasks</h4><ul><li>CursorBench 4.0<ul><li>Introduced new long-horizon problems.</li></ul></li></ul></section>
</section>`;
const html = `<h1>CursorBench 4.1</h1>${table}${table}${changelog}${methodology}`;

afterEach(() => vi.unstubAllGlobals());

describe("CursorBench", () => {
  it("auto-detects version and pairs each rounded score with its own cost and effort", () => {
    const parsed = parseCursorBench(html, fetchedAt);
    expect(parsed.version).toBe("4.1");
    expect(parsed.benchmarkRelease).toBe("2026-11-18");
    expect(parsed.entries).toHaveLength(3);
    expect(parsed.entries[0]).toMatchObject({
      rawName: "Opus 5.5 Max", score: 58.1, variant: "Max", harness: "Cursor · CursorBench 4.1",
      runId: "cursorbench-4.1:Opus 5.5 Max",
      extra: { tokensPerTask: 213070, stepsPerTask: 144 },
      cost: {
        usd: 11.88, statistic: "mean", method: "usage-estimate", fetchedAt, complete: true,
        scope: "CursorBench 4.1 · average model token cost per task",
      },
    });
    expect(parsed.entries[1].cost?.usd).toBe(3.87);
    expect(parsed.entries[0].runId).not.toBe(parsed.entries[1].runId);
    expect(parsed.entries[2].score).toBe(0);
    expect(parsed.entries[2].cost).toBeUndefined();
  });

  it("tracks future versions dynamically and leaves release date undefined when changelog has no matching entry", () => {
    const futureHtml = `<h1>CursorBench 5.0</h1>${table}${changelog}${methodology}`;
    const parsed = parseCursorBench(futureHtml, fetchedAt);
    expect(parsed.version).toBe("5.0");
    expect(parsed.benchmarkRelease).toBeUndefined();
    expect(parsed.entries[0]).toMatchObject({
      harness: "Cursor · CursorBench 5.0",
      runId: "cursorbench-5.0:Opus 5.5 Max",
      cost: { scope: "CursorBench 5.0 · average model token cost per task" },
    });
  });

  it("does not mistake token pricing or unverified cost statistics for average task costs", () => {
    expect(parseCursorBench(html.replaceAll("CostCost / task", "API Price $/M"), fetchedAt).entries.every((entry) => !entry.cost)).toBe(true);
    expect(parseCursorBench(html.replaceAll("CostCost / task", "Cost / task (P50)"), fetchedAt).entries.every((entry) => !entry.cost)).toBe(true);
    const unverified = parseCursorBench(html.replace(methodology, ""), fetchedAt);
    expect(unverified.entries.every((entry) => !entry.cost)).toBe(true);
    expect(unverified.warnings).not.toHaveLength(0);
  });

  it("rejects malformed headings, incomplete tables and conflicting responsive copies", () => {
    expect(() => parseCursorBench(html.replace("CursorBench 4.1", "CursorBench"), fetchedAt)).toThrow("unexpected heading");
    expect(() => parseCursorBench(html.replace("CursorBench 4.1", "Not Found"), fetchedAt)).toThrow("unexpected heading");
    expect(() => parseCursorBench(html.replaceAll("58.1%", "—"), fetchedAt)).toThrow("incomplete");
    expect(() => parseCursorBench(html.replace("$11.88", "$0.01"), fetchedAt)).toThrow("conflicting duplicate");
    expect(() => parseCursorBench("<h1>CursorBench 4.1</h1>", fetchedAt)).toThrow("no model score table");
  });

  it("keeps release and retrieval dates separate from pricing changelog dates", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(html)));
    const snapshot = await fetchCursorBench();
    expect(snapshot.benchmarkRelease).toBe("2026-11-18");
    expect(snapshot.sourceUpdatedAt).toBeUndefined();
    expect(snapshot.entries[0].date).toBeUndefined();
    expect(snapshot.costStatus?.status).toBe("available");
    expect(vi.mocked(fetch).mock.calls[0][1]?.cache).toBe("no-cache");
  });
});
