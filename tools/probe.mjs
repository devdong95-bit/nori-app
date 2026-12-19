const UA = "Mozilla/5.0 (compatible; nori-econ/1.0)";
const loader = "https://data.krx.co.kr/comm/srt/srtLoader/index.cmd?screenId=MDCSTAT300&isuCd=005930";
const r = await fetch(loader, { headers: { "User-Agent": UA } });
const ck = (r.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; ");
const html = await r.text();
const i = html.indexOf("MDCSTAT300_FORM"); console.log("FORM", html.slice(i, i + 6000).replace(/\s+/g, " "));
const j = html.indexOf("MDCSTAT30001_OUT"); console.log("GRID", html.slice(j - 2500, j + 3000).replace(/\s+/g, " "));
const isin = html.match(/KR7\d{6}\d{3}|KR\w{10}/); console.log("ISIN?", isin && isin[0]);
for (const p of [{ isuCd: "KR7005930003" }, { isuCd: "005930" }]) {
  const body = new URLSearchParams({ locale: "ko_KR", ...p, tboxisuCd_finder_srtisu0_0: "005930/삼성전자", isuCd2: "", codeNmisuCd_finder_srtisu0_0: "삼성전자", param1isuCd_finder_srtisu0_0: "", strtDd: "20261101", endDd: "20261218", share: "1", money: "1", csvxls_isNo: "false" });
  const x = await fetch("https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd?bld=dbms/MDC_OUT/STAT/srt/MDCSTAT30001_OUT", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest", Referer: loader, Cookie: ck }, body });
  console.log("OUT", p.isuCd, x.status, (await x.text()).replace(/\s+/g, " ").slice(0, 600));
}
