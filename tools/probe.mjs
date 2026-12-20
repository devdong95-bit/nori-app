const O = "https://devdong95-bit.github.io";
const urls = [
  "https://m.stock.naver.com/api/stock/005930/basic",
  "https://api.stock.naver.com/chart/domestic/item/005930/minute?startDateTime=202612180900&endDateTime=202612181530",
  "https://api.stock.naver.com/chart/domestic/item/005930?periodType=minute",
  "https://polling.finance.naver.com/api/realtime/domestic/stock/005930",
  "https://query1.finance.yahoo.com/v8/finance/chart/005930.KS?range=1d&interval=5m",
  "https://fchart.stock.naver.com/siseJson.nhn?symbol=005930&requestType=1&startTime=20261218&endTime=20261218&timeframe=minute",
];
for (const u of urls) { try { const r = await fetch(u, { headers: { Origin: O, "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" } }); console.log("URL", u, r.status, "ACAO=", r.headers.get("access-control-allow-origin"), (await r.text()).replace(/\s+/g, " ").slice(0, 250)); } catch (e) { console.log("ERR", u, e.message); } }
