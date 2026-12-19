const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" };
const page = "https://stock.naver.com/domestic/stock/005930/shortTrade";
const r = await fetch(page, { headers: H }); const html = await r.text(); console.log("PAGE", r.status, html.length);
for (const m of html.matchAll(/.{0,100}(?:short|공매도|대차).{0,200}/gi)) console.log("HTML ", m[0].replace(/\s+/g, " ").slice(0, 300));
const srcs = [...new Set([...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map(m => m[1]))];
console.log("SCRIPTS", srcs.length);
const apis = new Set();
for (const s of srcs) {
  const u = s.startsWith("http") ? s : "https://stock.naver.com" + s;
  try { const js = await (await fetch(u, { headers: H })).text();
    for (const m of js.matchAll(/["'`]([^"'`\s]*\/api\/[^"'`\s]*)["'`]/g)) apis.add(m[1]);
    for (const m of js.matchAll(/.{0,200}(?:shortTrade|shortSell|ShortSell|공매도).{0,250}/g)) if (!/shortTrade\$\/,mobileUrl/.test(m[0])) console.log("=== ", u.slice(-30), m[0].replace(/\s+/g, " "));
  } catch (e) { console.log("ERR", u, e.message); }
}
for (const a of apis) console.log("API", a);
