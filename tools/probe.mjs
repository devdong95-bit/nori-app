const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" };
const seen = new Set();
for (const page of ["https://stock.naver.com/domestic/stock/005930/total", "https://stock.naver.com/domestic/stock/005930/price", "https://m.stock.naver.com/domestic/stock/005930/total"]) {
  let html = ""; try { const r = await fetch(page, { headers: H }); html = await r.text(); console.log("PAGE", page, r.status, html.length); } catch (e) { console.log("PAGEERR", page, e.message); continue; }
  const base = new URL(page).origin;
  const srcs = [...html.matchAll(/src="([^"]+\.js)"/g)].map(m => m[1]);
  for (const s of srcs) {
    const u = s.startsWith("http") ? s : base + s; if (seen.has(u)) continue; seen.add(u);
    try { const js = await (await fetch(u, { headers: H })).text();
      for (const m of js.matchAll(/.{0,140}(?:[Ss]hort[A-Z_a-z]*|공매도).{0,180}/g)) console.log("=== ", u.slice(-40), m[0].replace(/\s+/g, " "));
    } catch (e) { console.log("ERR", u, e.message); }
  }
}
const cands = [
  "https://m.stock.naver.com/api/stock/005930/shortSelling",
  "https://m.stock.naver.com/api/stock/005930/shortSellingTrend",
  "https://m.stock.naver.com/api/stock/005930/short",
  "https://stock.naver.com/api/domestic/stock/005930/shortSelling",
  "https://stock.naver.com/api/domestic/stock/005930/shortSelling/trend",
  "https://stock.naver.com/api/domestic/stock/005930/shortSellingTrend",
];
for (const u of cands) { try { const r = await fetch(u, { headers: H }); console.log("URL", u, r.status, (await r.text()).slice(0, 300)); } catch (e) { console.log("URLERR", u, e.message); } }
try {
  const body = new URLSearchParams({ bld: "dbms/MDC/STAT/srt/MDCSTAT30102", locale: "ko_KR", isuCd: "KR7005930003", strtDd: "20261101", endDd: "20261218", share: "1", money: "1" });
  const r = await fetch("http://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd", { method: "POST", headers: { ...H, "Content-Type": "application/x-www-form-urlencoded", Referer: "http://data.krx.co.kr/contents/MDC/MDI/mdiLoader/index.cmd" }, body });
  console.log("KRX", r.status, (await r.text()).slice(0, 400));
} catch (e) { console.log("KRXERR", e.message); }
