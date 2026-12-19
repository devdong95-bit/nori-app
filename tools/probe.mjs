const UA = "Mozilla/5.0 (compatible; nori-econ/1.0)";
const loader = "https://data.krx.co.kr/comm/srt/srtLoader/index.cmd?screenId=MDCSTAT300&isuCd=005930";
const r = await fetch(loader, { headers: { "User-Agent": UA } });
const ck = (r.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
const html = await r.text(); console.log("LOADER", r.status, html.length, "cookie", ck.replace(/=.*?(;|$)/g, "=…$1"));
for (const m of html.matchAll(/.{0,120}(?:bld|MDCSTAT|getJsonData|\.cmd).{0,160}/g)) console.log("HTML ", m[0].replace(/\s+/g, " "));
const srcs = [...new Set([...html.matchAll(/src="([^"]+\.js[^"]*)"/g)].map(m => m[1]))]; console.log("SCRIPTS", srcs.join(" "));
for (const s of srcs.slice(0, 15)) { const u = new URL(s, loader).href; try { const js = await (await fetch(u, { headers: { "User-Agent": UA, Cookie: ck } })).text(); for (const m of js.matchAll(/.{0,100}(?:srt\/|MDCSTAT3|getJsonData).{0,140}/g)) console.log("JS", u.slice(-40), m[0].replace(/\s+/g, " ")); } catch (e) { console.log("ERR", u, e.message); } }
for (const s of ["MDCSTAT30001", "MDCSTAT30101", "MDCSTAT30102", "MDCSTAT30401", "MDCSTAT30501", "MDCSTAT30502", "MDCSTAT30301"]) {
  for (const p of [{ isuCd: "KR7005930003" }, { isuCd: "005930" }]) {
    try {
      const body = new URLSearchParams({ bld: "dbms/MDC/STAT/srt/" + s, locale: "ko_KR", ...p, strtDd: "20261101", endDd: "20261218", searchType: "1", mktId: "STK", inqCond: "STMFRTSCIFDRFS", share: "1", money: "1", csvxls_isNo: "false" });
      const x = await fetch("https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest", Referer: loader, Cookie: ck }, body });
      console.log("BLD", s, p.isuCd, x.status, (await x.text()).replace(/\s+/g, " ").slice(0, 300));
    } catch (e) { console.log("BLDERR", s, e.message); }
  }
}
