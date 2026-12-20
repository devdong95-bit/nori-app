/* 공휴일·대체공휴일: 한국천문연구원 특일 정보(공공데이터포털). 하루 한 번, 작년~내후년.
   holidays.json = { updated, years:[..], days: { "2026-01-01": "1월1일", ... } } */
import { dataKey, getJson, items, readJson, writeJson, status, kDay } from "./lib.mjs";
const DIR = process.argv[2] || ".";
const P = DIR + "/holidays.json", prev = readJson(P);
const key = dataKey();
if (!key) { status(DIR, "holiday", "skip", "DATA_GO_KR_KEY 없음"); process.exit(0); }
if (prev && Date.now() - Date.parse(prev.updated) < 20 * 3600e3) process.exit(0);
const y = Number(kDay().slice(0, 4)), days = {}, years = [];
try {
  for (const yy of [y - 1, y, y + 1, y + 2]) {
    const j = await getJson(`https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo?serviceKey=${key}&solYear=${yy}&numOfRows=100&pageNo=1&_type=json`);
    const its = items(j); if (its.length) years.push(yy);
    for (const it of its) {
      if (it.isHoliday && it.isHoliday !== "Y") continue;
      const s = String(it.locdate), ds = s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8);
      days[ds] = days[ds] ? days[ds] + " · " + it.dateName : String(it.dateName || "공휴일");
    }
  }
  if (!years.length) throw new Error("받은 공휴일이 없습니다");
  writeJson(P, { updated: new Date().toISOString(), years, days });
  status(DIR, "holiday", true, years.join("·") + "년 " + Object.keys(days).length + "일");
} catch (e) { status(DIR, "holiday", false, e.message); }
