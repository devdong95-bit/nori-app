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
/* 한국은행 ECOS 공개 sample 키(한 번에 10줄까지) */
const ECOS = [
  { id: "krbase", name: "한국 기준금리", g: "rate", u: "%", d: 2, tbl: "722Y001", item: "0101000" },
  { id: "kr3y", name: "국고채 3년", g: "rate", u: "%", d: 3, tbl: "817Y002", item: "010200000" },
];

const UA = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)", Accept: "application/json" };
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA });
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

async function ecos(c) {
  const end = new Date(Date.now() + 9 * 3600e3), start = new Date(end - 13 * 86400e3);
  const f = d => d.toISOString().slice(0, 10).replace(/-/g, "");
  const path = `ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10/${c.tbl}/D/${f(start)}/${f(end)}/${c.item}`;
  let j;
  try { j = await getJson("https://" + path); }
  catch (e) { console.log("ECOS https 실패:", e.cause ? e.cause.code || e.cause.message : e.message); j = await getJson("http://" + path); }
  const rows = (j.StatisticSearch && j.StatisticSearch.row) || [];
  if (!rows.length) throw new Error(j.RESULT ? j.RESULT.MESSAGE : "자료 없음");
  const h = rows.map(x => [x.TIME.slice(0, 4) + "-" + x.TIME.slice(4, 6) + "-" + x.TIME.slice(6, 8), Number(x.DATA_VALUE)]);
  return { price: h.at(-1)[1], prev: h.length > 1 ? h.at(-2)[1] : null, at: h.at(-1)[0], hist: h };
}

let old = {};
try { if (PREV && existsSync(PREV)) for (const x of JSON.parse(readFileSync(PREV, "utf8")).items) old[x.id] = x; } catch (e) {}

const items = [], errs = [];
for (const c of [...YAHOO, ...ECOS]) {
  const meta = { id: c.id, name: c.name, g: c.g, u: c.u || "", d: c.d };
  try {
    let v = await (c.sym ? yahoo(c) : ecos(c));
    if (c.per) {
      const base = items.find(x => x.id === c.per); if (!base) throw new Error(c.per + " 없음");
      const bm = new Map(base.hist), h = [];
      for (const [d, x] of v.hist) if (bm.has(d) && x) h.push([d, rnd(bm.get(d) / x, c.d + 1)]);
      if (h.length) h[h.length - 1][1] = rnd(base.price / v.price, c.d + 1);
      v = { price: h.length ? h.at(-1)[1] : rnd(base.price / v.price, c.d + 1), prev: h.length > 1 ? h.at(-2)[1] : null, at: v.at, hist: h };
    }
    /* ECOS는 열흘치만 오니, 지난 파일의 기록과 합쳐 1년치를 쌓는다. */
    if (!c.sym && old[c.id] && old[c.id].hist) {
      const m = new Map(old[c.id].hist); for (const [d, x] of v.hist) m.set(d, x);
      const cut = new Date(Date.now() - 370 * 86400e3).toISOString().slice(0, 10);
      v.hist = [...m.entries()].filter(([d]) => d >= cut).sort((a, b) => a[0] < b[0] ? -1 : 1);
    }
    items.push({ ...meta, ...v });
  } catch (e) {
    errs.push(c.id + ": " + e.message + (e.cause ? " (" + (e.cause.code || e.cause.message) + ")" : ""));
    if (old[c.id]) items.push({ ...old[c.id], ...meta, stale: true });
  }
}
writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString(), items, errs }));
console.log(`ok ${items.length - errs.length}/${YAHOO.length + ECOS.length}`, errs.join(" | "));
if (items.length === 0) process.exit(1);
