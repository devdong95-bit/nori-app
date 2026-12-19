/* 증시자금동향(네이버 증권): 고객예탁금·신용잔고(억원), 최근 약 1년. 시장 전체 값이라 파일 하나.
   deposit.json = { at, rows: [[날짜, 고객예탁금, 신용잔고], ...] }
   사용법: node deposit.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.argv[2] || "out", "deposit.json"), PREV = join(process.argv[3] || "prev", "deposit.json");
let old = { at: 0, rows: [] }; try { if (existsSync(PREV)) old = JSON.parse(readFileSync(PREV, "utf8")); } catch (e) {}
const f = d => new Date(d + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
const m = new Map(old.rows.map(r => [r[0], r]));
/* 한 번에 40거래일쯤만 주므로 50일씩 끊어 400일을 거슬러 받는다(지난 자료가 있으면 최근 100일만). */
const back = old.rows.length > 200 ? 100 : 400;
let got = 0;
for (let e = 0; e < back; e += 50) {
  try {
    const r = await fetch(`https://stock.naver.com/api/domestic/market/trendDeposit/chart?startDate=${f(Date.now() - (e + 50) * 86400e3)}&endDate=${f(Date.now() - e * 86400e3)}`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)", Accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json(), list = Array.isArray(j) ? j : j.content || j.data || [];
    const n = v => Number(String(v ?? "").replace(/[,+]/g, "")) || null;
    for (const x of list) { const b = String(x.bizdate || ""); if (b.length !== 8) continue; m.set(b.slice(0, 4) + "-" + b.slice(4, 6) + "-" + b.slice(6), [b.slice(0, 4) + "-" + b.slice(4, 6) + "-" + b.slice(6), n(x.customerDeposit), n(x.creditLoan)]); }
    got += list.length;
  } catch (err) { console.log("예탁금 실패:", err.message); }
}
console.log("예탁금:", got, "일 받음, 모두", m.size, "일");
const rows = [...m.values()].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-400);
writeFileSync(OUT, JSON.stringify({ at: Date.now(), rows }));
