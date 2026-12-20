/* 미세먼지: 에어코리아 시도별 실시간 측정정보(전국 한 번에). 시도 평균과 측정소별 값을 남긴다.
   air.json = { updated, at, sido: { 서울: { pm10, pm25, n } }, st: [[측정소, 시도, pm10, pm25]] } */
import { dataKey, getJson, items, readJson, writeJson, status } from "./lib.mjs";
const DIR = process.argv[2] || ".";
const key = dataKey();
if (!key) { status(DIR, "air", "skip", "DATA_GO_KR_KEY 없음"); process.exit(0); }
try {
  const its = items(await getJson(`https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty?serviceKey=${key}&returnType=json&numOfRows=1000&pageNo=1&sidoName=${encodeURIComponent("전국")}&ver=1.0`));
  if (!its.length) throw new Error("측정값이 없습니다");
  const num = v => { const n = Number(v); return v === "-" || v === "" || v == null || isNaN(n) ? null : n; };
  const acc = {}, st = []; let at = "";
  for (const it of its) {
    const a = num(it.pm10Value), b = num(it.pm25Value), s = it.sidoName; at = at > it.dataTime ? at : it.dataTime;
    st.push([it.stationName, s, a, b]);
    const x = acc[s] = acc[s] || { s10: 0, n10: 0, s25: 0, n25: 0 };
    if (a != null) { x.s10 += a; x.n10++; } if (b != null) { x.s25 += b; x.n25++; }
  }
  const sido = {};
  for (const [s, x] of Object.entries(acc)) sido[s] = { pm10: x.n10 ? Math.round(x.s10 / x.n10) : null, pm25: x.n25 ? Math.round(x.s25 / x.n25) : null, n: Math.max(x.n10, x.n25) };
  writeJson(DIR + "/air.json", { updated: new Date().toISOString(), at, sido, st });
  status(DIR, "air", true, Object.keys(sido).length + "개 시도 · " + st.length + "개 측정소 · " + at);
} catch (e) { status(DIR, "air", false, e.message); }
