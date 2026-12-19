/* 투자자별 순매수(외국인·기관·개인, 주식 수) 모으기: 네이버 증권 모바일 API(종목별 일별 매매동향).
   상장사 전체를 돌아가며 받는다(시간 제한 안에서, 오래된 것부터). 처음엔 약 1년치를 거슬러 받고, 그 뒤엔 최근 것만.
   flows/<종목코드>.json = [[날짜, 외국인, 기관, 개인], ...] (오래된 것부터, 최대 1년)
   사용법: node flows.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.argv[2] || "out", "flows"), PREV = join(process.argv[3] || "prev", "flows");
const BUDGET = Number(process.env.FLOWS_BUDGET_MS) || 4 * 60e3;
mkdirSync(OUT, { recursive: true });
if (existsSync(PREV)) for (const f of readdirSync(PREV)) copyFileSync(join(PREV, f), join(OUT, f));
const corpsPath = [join(process.argv[2] || "out", "dart", "corps.json"), join(process.argv[3] || "prev", "dart", "corps.json")].find(existsSync);
if (!corpsPath) { console.log("종목 목록 없음"); process.exit(0); }
const codes = JSON.parse(readFileSync(corpsPath, "utf8")).list.filter(c => c[3] === "Y" || c[3] === "K").map(c => c[0]);
let meta = {}; try { meta = JSON.parse(readFileSync(join(OUT, "meta.json"), "utf8")); } catch (e) {}
const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)", Accept: "application/json" };
const n = s => Number(String(s || "0").replace(/[,+]/g, "")) || 0;
const cut = new Date(Date.now() + 9 * 3600e3 - 370 * 86400e3).toISOString().slice(0, 10);
async function page(code, before) {
  const r = await fetch(`https://m.stock.naver.com/api/stock/${code}/trend?pageSize=60${before ? "&bizdate=" + before : ""}`, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return (await r.json()).map(x => [x.bizdate.slice(0, 4) + "-" + x.bizdate.slice(4, 6) + "-" + x.bizdate.slice(6, 8), n(x.foreignerPureBuyQuant), n(x.organPureBuyQuant), n(x.individualPureBuyQuant)]);
}
async function one(code) {
  const f = join(OUT, code + ".json"); let old = []; try { old = JSON.parse(readFileSync(f, "utf8")); } catch (e) {}
  const m = new Map(old.map(r => [r[0], r]));
  let rows = await page(code); for (const r of rows) m.set(r[0], r);
  /* 처음이면 1년치까지 거슬러 받는다(60일씩). */
  let guard = 0;
  while (!old.length && rows.length && rows.at(-1)[0] > cut && guard++ < 5) {
    const d = new Date(rows.at(-1)[0]); d.setDate(d.getDate() - 1);
    rows = await page(code, d.toISOString().slice(0, 10).replace(/-/g, "")); for (const r of rows) m.set(r[0], r);
  }
  const out = [...m.values()].filter(r => r[0] >= cut).sort((a, b) => a[0] < b[0] ? -1 : 1);
  writeFileSync(f, JSON.stringify(out)); meta[code] = Date.now();
}
const todo = codes.sort((a, b) => (meta[a] || 0) - (meta[b] || 0)).filter(c => Date.now() - (meta[c] || 0) > 3 * 3600e3);
const t0 = Date.now(); let ok = 0, fail = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (todo.length && Date.now() - t0 < BUDGET && fail < 40) { const c = todo.shift(); try { await one(c); ok++; } catch (e) { fail++; meta[c] = Date.now() - 2 * 3600e3; } }
}));
writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta));
console.log(`수급: ${ok}종목 받음, 실패 ${fail}, 남은 ${todo.length}, ${Math.round((Date.now() - t0) / 1000)}초`);
