/* 환율: 한국수출입은행 현재환율(AP01). 영업일 오전 11시쯤 고시된다. 고시 전·휴일에는 빈 목록이라 지난 값을 둔다.
   날마다 쌓아 1년치 추이를 남긴다.
   fx.json = { updated, date, rates: [{ cur, name, base, ttb, tts }], hist: { USD: [[날짜, 매매기준율]], ... } } */
import { getJson, readJson, writeJson, status, kst } from "./lib.mjs";
const DIR = process.argv[2] || ".";
const P = DIR + "/fx.json", prev = readJson(P, { hist: {} });
const key = (process.env.KOREAEXIM_API_KEY || "").trim();
if (!key) { status(DIR, "exim", "skip", "KOREAEXIM_API_KEY 없음"); process.exit(0); }
const num = v => Number(String(v || "").replace(/,/g, "")) || null;
const yyyymmdd = d => d.toISOString().slice(0, 10).replace(/-/g, "");
try {
  let got = null, date = "";
  /* 오늘부터 거꾸로 영업일을 찾는다 */
  for (let i = 0; i < 6 && !got; i++) {
    const d = kst(Date.now() - i * 86400e3), q = yyyymmdd(d);
    if (prev.date === d.toISOString().slice(0, 10) && i > 0) break;
    let j;
    for (const host of ["oapi.koreaexim.go.kr", "www.koreaexim.go.kr"]) {
      try { j = await getJson(`https://${host}/site/program/financial/exchangeJSON?authkey=${encodeURIComponent(key)}&searchdate=${q}&data=AP01`, 2); break; }
      catch (e) { if (host !== "oapi.koreaexim.go.kr") throw e; }
    }
    if (Array.isArray(j) && j.length && j[0].result === 1) { got = j; date = d.toISOString().slice(0, 10); }
    else if (Array.isArray(j) && j.length && j[0].result !== 1) throw new Error({ 2: "DATA 코드 오류", 3: "인증키 오류", 4: "하루 호출 한도 초과" }[j[0].result] || "결과 " + j[0].result);
  }
  if (!got) { status(DIR, "exim", true, "새 고시 없음 (" + (prev.date || "자료 없음") + ")"); process.exit(0); }
  const rates = got.map(x => ({ cur: x.cur_unit, name: x.cur_nm, base: num(x.deal_bas_r), ttb: num(x.ttb), tts: num(x.tts) })).filter(x => x.base);
  const hist = prev.hist || {}, cut = kst(Date.now() - 400 * 86400e3).toISOString().slice(0, 10);
  for (const r of rates) {
    const h = (hist[r.cur] || []).filter(p => p[0] !== date && p[0] >= cut); h.push([date, r.base]); h.sort((a, b) => a[0] < b[0] ? -1 : 1); hist[r.cur] = h;
  }
  writeJson(P, { updated: new Date().toISOString(), date, rates, hist });
  status(DIR, "exim", true, date + " 고시 " + rates.length + "개 통화");
} catch (e) { status(DIR, "exim", false, e.message); }
