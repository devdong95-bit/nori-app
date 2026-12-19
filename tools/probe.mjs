const U = ["https://m.stock.naver.com/api/stock/005930/trend?pageSize=5", "https://finance.naver.com/item/frgn.naver?code=005930", "https://finance.naver.com/sise/sise_deposit.naver", "https://m.stock.naver.com/api/stock/005930/integration"];
for (const u of U) {
  try { const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" }, signal: AbortSignal.timeout(20000) });
    const b = Buffer.from(await r.arrayBuffer()); const t = new TextDecoder(/euc-kr/i.test(r.headers.get("content-type") || "") ? "euc-kr" : "utf-8").decode(b);
    console.log("=== ", u, r.status, r.headers.get("content-type")); console.log(t.replace(/\s+/g, " ").slice(0, 3000));
  } catch (e) { console.log("=== ", u, "ERR", e.message); }
}
