const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" };
const html = await (await fetch("https://stock.naver.com/market/stock/kr/deposit", { headers: H })).text();
const srcs = [...html.matchAll(/src="([^"]+\.js)"/g)].map(m => m[1]);
console.log("SCRIPTS", srcs.length);
for (const s of srcs) {
  try { const js = await (await fetch(s.startsWith("http") ? s : "https://stock.naver.com" + s, { headers: H })).text();
    let i = -1, n = 0; while ((i = js.search(/deposit/i) , i >= 0) && n < 1) { n++; }
    for (const m of js.matchAll(/.{0,160}[Dd]eposit.{0,200}/g)) console.log("=== ", s.slice(-40), m[0].replace(/\s+/g, " "));
  } catch (e) { console.log("ERR", s, e.message); }
}
for (const u of ["https://stock.naver.com/api/domestic/market/deposit", "https://stock.naver.com/api/securityFe/api/market/deposit", "https://m.stock.naver.com/front-api/marketIndex/deposit"]) { try { const r = await fetch(u, { headers: H }); console.log("URL", u, r.status, (await r.text()).slice(0, 300)); } catch (e) {} }
