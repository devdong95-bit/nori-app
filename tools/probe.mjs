const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)" };
async function show(u, opt) {
  try { const r = await fetch(u, { headers: { ...H, ...(opt && opt.headers) }, method: opt ? "POST" : "GET", body: opt && opt.body, signal: AbortSignal.timeout(20000) });
    const t = await r.text(); console.log("=== ", u, r.status, r.headers.get("content-type")); console.log(t.replace(/\s+/g, " ").slice(0, 1500));
  } catch (e) { console.log("=== ", u, "ERR", e.message); }
}
await show("https://m.stock.naver.com/api/stock/005930/trend?pageSize=60&bizdate=20260901");
await show("https://m.stock.naver.com/api/index/KOSPI/trend");
await show("https://m.stock.naver.com/api/index/KOSPI/integration");
await show("https://freesis.kofia.or.kr/meta/getMetaDataList.do", { headers: { "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify({ dmSearch: { tmpV40: "1000000", tmpV41: "1", tmpV1: "D", tmpV45: "20261101", tmpV46: "20261218", OBJ_NM: "STATSCU0100000060BO" } }) });
await show("https://finance.naver.com/sise/sise_deposit.nhn");
