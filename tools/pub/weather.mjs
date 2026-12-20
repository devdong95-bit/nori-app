/* 날씨: 기상청 단기예보(동네예보) + 초단기실황. 전국 주요 도시 격자마다 받아 둔다.
   앱은 내 위치에서 가장 가까운 도시를 고른다.
   weather.json = { updated, base, spots: [{ n, sido, lat, lon, now:{t,pty,reh,wsd,rn1,at}, d:{날짜:{mn,mx,sky,pty,pop}}, h:[[YYYY-MM-DDTHH, 기온, 하늘, 강수형태, 강수확률]] }] } */
import { dataKey, getJson, items, readJson, writeJson, status, kst, pad } from "./lib.mjs";
const DIR = process.argv[2] || ".";
const P = DIR + "/weather.json", prev = readJson(P, { spots: [] });
const key = dataKey();
if (!key) { status(DIR, "kma", "skip", "DATA_GO_KR_KEY 없음"); process.exit(0); }
export const SPOTS = [
  ["서울", "서울", 37.5665, 126.978], ["수원", "경기", 37.2636, 127.0286], ["고양", "경기", 37.6584, 126.832], ["성남", "경기", 37.42, 127.1267],
  ["인천", "인천", 37.4563, 126.7052], ["춘천", "강원", 37.8813, 127.7298], ["강릉", "강원", 37.7519, 128.8761], ["청주", "충북", 36.6424, 127.489],
  ["천안", "충남", 36.8151, 127.1139], ["홍성", "충남", 36.6012, 126.6608], ["대전", "대전", 36.3504, 127.3845], ["세종", "세종", 36.48, 127.289],
  ["전주", "전북", 35.8242, 127.148], ["광주", "광주", 35.1595, 126.8526], ["목포", "전남", 34.8118, 126.3922], ["여수", "전남", 34.7604, 127.6622],
  ["대구", "대구", 35.8714, 128.6014], ["안동", "경북", 36.5684, 128.7294], ["포항", "경북", 36.019, 129.3435], ["울산", "울산", 35.5384, 129.3114],
  ["부산", "부산", 35.1796, 129.0756], ["창원", "경남", 35.228, 128.6811], ["진주", "경남", 35.18, 128.1076], ["제주", "제주", 33.4996, 126.5312], ["서귀포", "제주", 33.2541, 126.56]
];
/* 위경도 → 기상청 격자 (람베르트 정각원추) */
export function toGrid(lat, lon) {
  const RE = 6371.00877 / 5.0, D = Math.PI / 180, s1 = 30 * D, s2 = 60 * D, olon = 126 * D, olat = 38 * D;
  let sn = Math.log(Math.cos(s1) / Math.cos(s2)) / Math.log(Math.tan(Math.PI * .25 + s2 * .5) / Math.tan(Math.PI * .25 + s1 * .5));
  const sf = Math.pow(Math.tan(Math.PI * .25 + s1 * .5), sn) * Math.cos(s1) / sn, ro = RE * sf / Math.pow(Math.tan(Math.PI * .25 + olat * .5), sn);
  const ra = RE * sf / Math.pow(Math.tan(Math.PI * .25 + lat * D * .5), sn);
  let th = lon * D - olon; if (th > Math.PI) th -= 2 * Math.PI; if (th < -Math.PI) th += 2 * Math.PI; th *= sn;
  return [Math.floor(ra * Math.sin(th) + 43 + .5), Math.floor(ro - ra * Math.cos(th) + 136 + .5)];
}
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, "");
/* 단기예보 발표: 02·05·08·11·14·17·20·23시, 10분 뒤부터 받을 수 있다 */
function vilBase() {
  const k = kst(Date.now() - 15 * 60e3); let h = k.getUTCHours();
  const hs = [23, 20, 17, 14, 11, 8, 5, 2].find(x => x <= h);
  if (hs === undefined) { const y = kst(Date.now() - 15 * 60e3 - 86400e3); return [ymd(y), "2300"]; }
  return [ymd(k), pad(hs) + "00"];
}
/* 초단기실황: 매시 정각 자료, 40분 뒤부터 */
function ncstBase() { const k = kst(Date.now() - 45 * 60e3); return [ymd(k), pad(k.getUTCHours()) + "00"]; }
const API = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/";
const [vd, vt] = vilBase(), [nd, nt] = ncstBase();
const old = new Map((prev.spots || []).map(s => [s.n, s]));
const out = []; let fails = 0, lastErr = "";
async function one([n, sido, lat, lon]) {
  const [nx, ny] = toGrid(lat, lon), o = old.get(n) || {};
  const sp = { n, sido, lat, lon, nx, ny, now: o.now || null, d: o.d || {}, h: o.h || [] };
  try {
    const f = items(await getJson(`${API}getVilageFcst?serviceKey=${key}&pageNo=1&numOfRows=1200&dataType=JSON&base_date=${vd}&base_time=${vt}&nx=${nx}&ny=${ny}`));
    const hours = new Map();
    for (const it of f) {
      const t = it.fcstDate.slice(0, 4) + "-" + it.fcstDate.slice(4, 6) + "-" + it.fcstDate.slice(6, 8), hh = it.fcstTime.slice(0, 2), k = t + "T" + hh;
      const v = it.fcstValue, row = hours.get(k) || { t: null, sky: null, pty: null, pop: null };
      if (it.category === "TMP") row.t = Number(v);
      if (it.category === "SKY") row.sky = Number(v);
      if (it.category === "PTY") row.pty = Number(v);
      if (it.category === "POP") row.pop = Number(v);
      hours.set(k, row);
      const day = sp.d[t] = sp.d[t] || {};
      if (it.category === "TMN") day.mn = Number(v);
      if (it.category === "TMX") day.mx = Number(v);
    }
    const hs = [...hours.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
    sp.h = hs.slice(0, 72).map(([k, r]) => [k, r.t, r.sky, r.pty, r.pop]);
    /* 날마다: 강수확률 최대, 낮(6~18시) 하늘 상태 최빈, 비·눈이 한 번이라도 있으면 그 형태 */
    const byDay = new Map();
    for (const [k, r] of hs) { const d = k.slice(0, 10), x = byDay.get(d) || []; x.push([Number(k.slice(11)), r]); byDay.set(d, x); }
    for (const [d, rows] of byDay) {
      const day = sp.d[d] = sp.d[d] || {}, cnt = {};
      day.pop = Math.max(...rows.map(x => x[1].pop ?? 0));
      for (const [h, r] of rows) if (h >= 6 && h <= 18 && r.sky) cnt[r.sky] = (cnt[r.sky] || 0) + 1;
      const sky = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (sky) day.sky = Number(sky[0]);
      const p = rows.map(x => x[1].pty).filter(v => v > 0); day.pty = p.length ? p.sort((a, b) => p.filter(v => v === b).length - p.filter(v => v === a).length)[0] : 0;
      const ts = rows.map(x => x[1].t).filter(v => v != null);
      if (day.mn == null && ts.length >= 20) day.mn = Math.min(...ts);
      if (day.mx == null && ts.length >= 20) day.mx = Math.max(...ts);
    }
  } catch (e) { fails++; lastErr = e.message; }
  try {
    const c = items(await getJson(`${API}getUltraSrtNcst?serviceKey=${key}&pageNo=1&numOfRows=20&dataType=JSON&base_date=${nd}&base_time=${nt}&nx=${nx}&ny=${ny}`));
    const now = { at: nd.slice(0, 4) + "-" + nd.slice(4, 6) + "-" + nd.slice(6, 8) + "T" + nt.slice(0, 2) };
    for (const it of c) { const v = Number(it.obsrValue); if (it.category === "T1H") now.t = v; if (it.category === "PTY") now.pty = v; if (it.category === "REH") now.reh = v; if (it.category === "WSD") now.wsd = v; if (it.category === "RN1") now.rn1 = v; }
    if (now.t != null) sp.now = now;
  } catch (e) { lastErr = lastErr || e.message; }
  /* 지난 날은 사흘만 남긴다 */
  const cut = kst(Date.now() - 3 * 86400e3).toISOString().slice(0, 10);
  for (const d of Object.keys(sp.d)) if (d < cut) delete sp.d[d];
  return sp;
}
for (let i = 0; i < SPOTS.length; i += 5) out.push(...await Promise.all(SPOTS.slice(i, i + 5).map(one)));
if (fails < SPOTS.length) {
  writeJson(P, { updated: new Date().toISOString(), base: vd + vt, spots: out });
  status(DIR, "kma", true, out.length + "개 도시" + (fails ? " (" + fails + "곳 실패: " + lastErr + ")" : ""));
} else status(DIR, "kma", false, lastErr);
