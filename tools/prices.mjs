/* 상장사 주가(1년 일별 종가) 모으기. 앱의 관심종목은 사용자 드라이브에만 있어서 Actions가 알 수 없으므로,
   코스피·코스닥 전 종목을 돌아가며 받는다(한 번에 PER_RUN개, 가장 오래된 것부터).
   prices/<종목코드>.json = [[날짜, 종가], ...], prices/meta.json = { 종목코드: 받은 시각(ms) }
   사용법: node prices.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.argv[2] || "out", "prices"), PREV = join(process.argv[3] || "prev", "prices");
const PER_RUN = Number(process.env.PRICES_PER_RUN) || 3000;
mkdirSync(OUT, { recursive: true });
const corpsPath = [join(process.argv[2] || "out", "dart", "corps.json"), join(process.argv[3] || "prev", "dart", "corps.json")].find(existsSync);
if (!corpsPath) { console.log("종목 목록 없음: 주가는 건너뜀"); process.exit(0); }
const corps = JSON.parse(readFileSync(corpsPath, "utf8")).list.filter(c => c[3] === "Y" || c[3] === "K");
/* 지난 파일은 그대로 이어 쓴다. */
if (existsSync(PREV)) for (const f of readdirSync(PREV)) copyFileSync(join(PREV, f), join(OUT, f));
let meta = {}; try { meta = JSON.parse(readFileSync(join(OUT, "meta.json"), "utf8")); } catch (e) {}
const todo = corps.map(c => [c[0], c[3]]).sort((a, b) => (meta[a[0]] || 0) - (meta[b[0]] || 0)).slice(0, PER_RUN);
const UA = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)", Accept: "application/json" };
const ymd = t => new Date(t * 1000 + 9 * 3600e3).toISOString().slice(0, 10);
let ok = 0, fail = 0, limited = 0;
async function one([code, mkt]) {
  const sym = code + (mkt === "K" ? ".KQ" : ".KS");
  for (let i = 0; i < 2; i++) {
    const r = await fetch(`https://query${i + 1}.finance.yahoo.com/v8/finance/chart/${sym}?range=1y&interval=1d`, { headers: UA, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (r && r.status === 429) { limited++; await new Promise(s => setTimeout(s, 3000)); continue; }
    if (!r || !r.ok) continue;
    const j = await r.json(), x = j.chart && j.chart.result && j.chart.result[0];
    if (!x || !x.timestamp) break;
    const q = x.indicators.quote[0], m = new Map();
    x.timestamp.forEach((t, k) => { const v = q.close[k]; if (v != null) m.set(ymd(t), Math.round(v * 100) / 100); });
    if (x.meta.regularMarketPrice != null && m.size) { const last = [...m.keys()].at(-1); m.set(last, x.meta.regularMarketPrice); }
    writeFileSync(join(OUT, code + ".json"), JSON.stringify([...m.entries()]));
    meta[code] = Date.now(); ok++; return;
  }
  meta[code] = Date.now() - 6 * 3600e3; fail++; // 실패한 것은 조금 뒤에 다시
}
const queue = [...todo];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length && limited < 30) await one(queue.shift()); }));
writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta));
console.log(`prices: ${ok} ok, ${fail} fail, 429 ${limited}회, 전체 ${corps.length}종목 중 받은 적 있음 ${Object.keys(meta).length}`);
