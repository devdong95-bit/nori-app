/* 경제 지표 모으기: GitHub Actions가 주기적으로 돌려 econ.json을 만든다.
   앱(브라우저)은 이 파일 하나만 읽는다. 시세 사이트 대부분은 브라우저에서 바로 부를 수 없어서(CORS) 이렇게 한다.
   항목 하나가 실패해도 나머지는 그대로 싣는다. 실패한 항목은 지난 파일의 값을 이어 쓴다. */
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const OUT = process.argv[2] || "econ.json";
const PREV = process.argv[3];

/* g: 묶음, u: 단위, d: 소수 자리, scale: 곱할 수 */
const YAHOO = [
  { id: "usdkrw", name: "원/달러", sym: "KRW=X", g: "fx", u: "원", d: 2 },
  { id: "jpykrw", name: "원/엔(100엔)", sym: "JPYKRW=X", g: "fx", u: "원", d: 2, scale: 100 },
  { id: "eurkrw", name: "원/유로", sym: "EURKRW=X", g: "fx", u: "원", d: 2 },
  { id: "cnykrw", name: "원/위안", sym: "CNY=X", g: "fx", u: "원", d: 2, per: "usdkrw" }, // 원/달러 ÷ 위안/달러
  { id: "kospi", name: "코스피", sym: "^KS11", g: "kr", d: 2 },
  { id: "kosdaq", name: "코스닥", sym: "^KQ11", g: "kr", d: 2 },
  { id: "spx", name: "S&P 500", sym: "^GSPC", g: "world", d: 2 },
  { id: "nasdaq", name: "나스닥", sym: "^IXIC", g: "world", d: 2 },
  { id: "dow", name: "다우존스", sym: "^DJI", g: "world", d: 2 },
  { id: "nikkei", name: "닛케이 225", sym: "^N225", g: "world", d: 2 },
  { id: "us10y", name: "미국 국채 10년", sym: "^TNX", g: "rate", u: "%", d: 3 },
  { id: "gold", name: "금 (온스)", sym: "GC=F", g: "cmd", u: "달러", d: 1 },
  { id: "wti", name: "WTI 유가", sym: "CL=F", g: "cmd", u: "달러", d: 2 },
  { id: "btc", name: "비트코인", sym: "BTC-KRW", g: "cmd", u: "원", d: 0 },
];
/* 미국 연준 FRED(키 없이 받는 CSV). 한국은행 ECOS는 GitHub 서버(해외)에서 접속이 막혀 쓰지 못한다. */
const FRED = [
  { id: "usfed", name: "미국 기준금리(상단)", g: "rate", u: "%", d: 2, fred: "DFEDTARU" },
  { id: "kr10y", name: "한국 국채 10년 (월평균)", g: "rate", u: "%", d: 2, fred: "IRLTLT01KRM156N", monthly: true },
];

const UA = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)", Accept: "application/json" };
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      if (r.status !== 429 && r.status < 500) throw new Error("HTTP " + r.status);
    } catch (e) { if (i === 2) throw e; }
    await new Promise(s => setTimeout(s, 1500 * (i + 1)));
  }
  throw new Error("재시도 실패");
}
const ymd = t => new Date(t * 1000 + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
const rnd = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

async function yahoo(c) {
  let j;
  for (const host of ["query1", "query2"]) {
    try { j = await getJson(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(c.sym)}?range=1y&interval=1d`); break; }
    catch (e) { if (host === "query2") throw e; }
  }
  const r = j.chart.result[0], q = r.indicators.quote[0], k = c.scale || 1, hist = [];
  r.timestamp.forEach((t, i) => { const v = q.close[i]; if (v != null) hist.push([ymd(t), rnd(v * k, c.d + 1)]); });
  /* 같은 날짜가 두 번 오면 뒤엣것 */
  const m = new Map(hist); const h = [...m.entries()];
  const price = r.meta.regularMarketPrice != null ? rnd(r.meta.regularMarketPrice * k, c.d + 1) : h.at(-1)[1];
  if (h.length) h[h.length - 1][1] = price;
  const prev = h.length > 1 ? h.at(-2)[1] : null;
  return { price, prev, at: r.meta.regularMarketTime ? new Date(r.meta.regularMarketTime * 1000).toISOString() : null, hist: h };
}

async function fred(c) {
  const since = new Date(Date.now() - (c.monthly ? 800 : 400) * 86400e3).toISOString().slice(0, 10);
  const r = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${c.fred}&cosd=${since}`, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const h = (await r.text()).trim().split("\n").slice(1).map(l => l.split(",")).filter(x => x[1] && x[1] !== "." && !isNaN(+x[1])).map(x => [x[0], +x[1]]);
  if (!h.length) throw new Error("자료 없음");
  /* 그래프는 바뀐 날만 점으로 찍어도 모양이 같다. 날마다 같은 값이면 줄인다. */
  const hh = h.filter((p, i) => i === 0 || i === h.length - 1 || p[1] !== h[i - 1][1] || i % 5 === 0);
  let prev = null; for (let i = h.length - 2; i >= 0; i--) if (h[i][1] !== h.at(-1)[1] || c.monthly) { prev = h[i][1]; break; }
  return { price: h.at(-1)[1], prev: c.monthly ? (h.length > 1 ? h.at(-2)[1] : null) : prev, at: h.at(-1)[0], hist: hh, month: !!c.monthly };
}

let old = {};
try { if (PREV && existsSync(PREV)) for (const x of JSON.parse(readFileSync(PREV, "utf8")).items) old[x.id] = x; } catch (e) {}

const items = [], errs = [];
for (const c of [...YAHOO, ...FRED]) {
  const meta = { id: c.id, name: c.name, g: c.g, u: c.u || "", d: c.d };
  try {
    let v = await (c.sym ? yahoo(c) : fred(c));
    if (c.per) {
      const base = items.find(x => x.id === c.per); if (!base) throw new Error(c.per + " 없음");
      const bm = new Map(base.hist), h = [];
      for (const [d, x] of v.hist) if (bm.has(d) && x) h.push([d, rnd(bm.get(d) / x, c.d + 1)]);
      if (h.length) h[h.length - 1][1] = rnd(base.price / v.price, c.d + 1);
      v = { price: h.length ? h.at(-1)[1] : rnd(base.price / v.price, c.d + 1), prev: h.length > 1 ? h.at(-2)[1] : null, at: v.at, hist: h };
    }
    items.push({ ...meta, ...v });
  } catch (e) {
    errs.push(c.id + ": " + e.message + (e.cause ? " (" + (e.cause.code || e.cause.message) + ")" : ""));
    if (old[c.id]) items.push({ ...old[c.id], ...meta, stale: true });
  }
}
writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), items, errs }));
console.log(`ok ${YAHOO.length + FRED.length - errs.length}/${YAHOO.length + FRED.length}`, errs.join(" | "));
if (items.length === 0) process.exit(1);
