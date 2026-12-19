const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" };
const t = await (await fetch("https://finance.naver.com/sise/sise_deposit.naver", { headers: H })).text();
console.log("LEN", t.length);
for (const k of ["예탁금", "deposit", "Deposit", "api/"]) { let i = -1, n = 0; while ((i = t.indexOf(k, i + 1)) >= 0 && n < 6) { console.log("=== ", k, t.slice(Math.max(0, i - 150), i + 250).replace(/\s+/g, " ")); n++; } }
for (const u of ["https://m.stock.naver.com/api/home/deposit", "https://m.stock.naver.com/front-api/market/deposit", "https://m.stock.naver.com/api/stocks/deposit", "https://api.stock.naver.com/marketindex/deposit"]) { try { const r = await fetch(u, { headers: H }); console.log("=== ", u, r.status, (await r.text()).slice(0, 300)); } catch (e) { console.log("=== ", u, e.message); } }
