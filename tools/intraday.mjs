/* 하루치 분 단위 주가(5분 간격): 네이버 금융 차트(fchart) — 브라우저에서는 CORS로 못 받아 Actions에서 모은다.
   상장사 전체를 돌아가며(시간 제한 안에서, 오래된 것부터) 가장 최근 거래일 하루치를 받는다. 지수(코스피·코스닥)는 매번.
   intraday/<코드|KOSPI|KOSDAQ>.json = { d: "YYYY-MM-DD", t: [["HH:MM", 종가], ...] }
   사용법: node intraday.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.argv[2] || "out", "intraday"), PREV = join(process.argv[3] || "prev", "intraday");
const BUDGET = Number(process.env.INTRA_BUDGET_MS) || 4 * 60e3;
mkdirSync(OUT, { recursive: true });
if (existsSync(PREV)) for (const f of readdirSync(PREV)) copyFileSync(join(PREV, f), join(OUT, f));
const corpsPath = [join(process.argv[2] || "out", "dart", "corps.json"), join(process.argv[3] || "prev", "dart", "corps.json")].find(existsSync);
const codes = corpsPath ? JSON.parse(readFileSync(corpsPath, "utf8")).list.filter(c => (c[3] === "Y" || c[3] === "K") && /^\d{6}$/.test(c[0])).map(c => c[0]) : [];
let meta = {}; try { meta = JSON.parse(readFileSync(join(OUT, "meta.json"), "utf8")); } catch (e) {}
const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" };
const kst = ms => new Date(ms + 9 * 3600e3);
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, "");
const now = kst(Date.now()), hm = now.getUTCHours() * 100 + now.getUTCMinutes(), wd = now.getUTCDay();
const open = wd >= 1 && wd <= 5 && hm >= 900 && hm <= 1540;
async function day(sym) {
  for (let back = 0; back < 7; back++) {
    const d = kst(Date.now() - back * 86400e3); if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    const r = await fetch(`https://fchart.stock.naver.com/siseJson.nhn?symbol=${sym}&requestType=1&startTime=${ymd(d)}&endTime=${ymd(d)}&timeframe=minute`, { headers: H, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const rows = JSON.parse((await r.text()).trim().replace(/'/g, '"')).slice(1).filter(x => x && x[4] != null);
    if (!rows.length) continue;
    const m = new Map();
    for (const x of rows) { const t = String(x[0]), h = +t.slice(8, 10), mi = +t.slice(10, 12), v = h * 100 + mi; if (v < 900 || v > 1530) continue; const k = String(h).padStart(2, "0") + ":" + String(Math.floor(mi / 5) * 5).padStart(2, "0"); if (!m.has(k) || t > m.get(k)[0]) m.set(k, [t, x[4]]); }
    const t = [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, v]) => [k, v[1]]);
    if (t.length) return { d: d.toISOString().slice(0, 10), t };
  }
  return null;
}
/* 지수는 Yahoo(5분봉, 최근 5일 중 마지막 거래일) */
async function yday(y) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(y)}?range=5d&interval=5m`, { headers: H, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const res = (await r.json()).chart.result[0], ts = res.timestamp || [], cl = res.indicators.quote[0].close || [];
  const pts = ts.map((t, i) => [kst(t * 1000), cl[i]]).filter(x => x[1] != null); if (!pts.length) return null;
  const d = pts.at(-1)[0].toISOString().slice(0, 10);
  const t = pts.filter(x => x[0].toISOString().slice(0, 10) === d).map(([x, v]) => [x.toISOString().slice(11, 16), Math.round(v * 100) / 100]).filter(x => x[0] >= "09:00" && x[0] <= "15:30");
  return t.length ? { d, t } : null;
}
for (const [s, y] of [["KOSPI", "^KS11"], ["KOSDAQ", "^KQ11"]]) { try { const j = await yday(y); if (j) { writeFileSync(join(OUT, s + ".json"), JSON.stringify(j)); console.log("지수", s, j.d, j.t.length); } else console.log("지수 없음", s); } catch (e) { console.log("지수 실패", s, e.message); } }
/* 장중에는 1시간 넘은 것부터, 장 밖에서는 마지막 장 마감 뒤에 받은 적 없는 것만 */
const closeMs = (() => { const d = kst(Date.now()); let back = hm >= 1540 && wd >= 1 && wd <= 5 ? 0 : 1; for (;; back++) { const x = kst(Date.now() - back * 86400e3); if (x.getUTCDay() >= 1 && x.getUTCDay() <= 5) return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), 6, 40); } })();
const todo = codes.sort((a, b) => (meta[a] || 0) - (meta[b] || 0)).filter(c => open ? Date.now() - (meta[c] || 0) > 60 * 60e3 : (meta[c] || 0) < closeMs);
const t0 = Date.now(); let ok = 0, fail = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (todo.length && Date.now() - t0 < BUDGET && fail < 40) { const c = todo.shift(); try { const j = await day(c); if (j) writeFileSync(join(OUT, c + ".json"), JSON.stringify(j)); meta[c] = Date.now(); ok++; } catch (e) { fail++; meta[c] = Date.now() - 50 * 60e3; } }
}));
writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta));
console.log(`분봉: ${ok}종목 받음, 실패 ${fail}, 남은 ${todo.length}, 장중 ${open}, ${Math.round((Date.now() - t0) / 1000)}초`);
