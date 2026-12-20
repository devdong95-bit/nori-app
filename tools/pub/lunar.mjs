/* 음양력: 한국천문연구원 음양력 정보(getSolCalInfo). 음력 매달 1일의 양력 날짜와 그 달 날 수를 모은다.
   한 번 받은 해는 다시 받지 않는다(한 번 돌 때 최대 BUDGET번 호출).
   lunar.json = { updated, months: { "2026": [[월, 윤(0/1), "양력 1일", 날수], ...] } }
   윤달은 따로 묻지 않고, 평달 끝과 다음 달 1일 사이의 빈틈으로 알아낸다. */
import { dataKey, getJson, items, readJson, writeJson, status, kDay, pad } from "./lib.mjs";
const DIR = process.argv[2] || ".";
const P = DIR + "/lunar.json", prev = readJson(P, { months: {} });
const key = dataKey();
if (!key) { status(DIR, "lunar", "skip", "DATA_GO_KR_KEY 없음"); process.exit(0); }
const Y0 = 1930, Y1 = Math.min(2050, Number(kDay().slice(0, 4)) + 20), BUDGET = 360;
const months = prev.months || {};
const addD = (ds, n) => new Date(Date.parse(ds + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
let calls = 0, err = "";
async function start(ly, lm) {
  calls++;
  const j = await getJson(`https://apis.data.go.kr/B090041/openapi/service/LrsrCldInfoService/getSolCalInfo?serviceKey=${key}&lunYear=${ly}&lunMonth=${pad(lm)}&lunDay=01&_type=json`);
  const all = items(j), ds = x => String(x.solYear) + "-" + pad(x.solMonth) + "-" + pad(x.solDay);
  const it = all.find(x => x.lunLeapmonth !== "윤") || all[0], lp = all.find(x => x.lunLeapmonth === "윤");
  if (!it) throw new Error(ly + "년 " + lm + "월 응답 없음");
  return [ds(it), Number(it.lunNday) || 0, lp ? ds(lp) : ""];
}
/* 가까운 해부터: 올해 → 앞뒤로 */
const cy = Number(kDay().slice(0, 4)), order = [];
for (let d = 0; cy - d >= Y0 || cy + d <= Y1; d++) { if (cy + d <= Y1) order.push(cy + d); if (d && cy - d >= Y0) order.push(cy - d); }
try {
  for (const y of order) {
    if (months[y] || calls + 13 > BUDGET) continue;
    const st = [];
    for (let m = 1; m <= 12; m++) st.push(await start(y, m));
    const nx = await start(y + 1, 1).catch(() => null);
    const out = [];
    for (let m = 1; m <= 12; m++) {
      const [s, n0, lp] = st[m - 1], next = m < 12 ? st[m][0] : nx ? nx[0] : "";
      const gap = next ? Math.round((Date.parse(next) - Date.parse(s)) / 864e5) : n0 || 30;
      const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
      if (gap > 31) {
        /* 이 달 뒤에 윤달이 있다 */
        const ls = lp || (n0 ? addD(s, n0) : "");
        if (!ls) throw new Error(y + "년 " + m + "월 윤달 날짜를 알 수 없음");
        out.push([m, 0, s, days(s, ls)]); out.push([m, 1, ls, days(ls, next)]);
      } else out.push([m, 0, s, gap]);
    }
    months[y] = out;
  }
} catch (e) { err = e.message; }
const n = Object.keys(months).length;
if (n) writeJson(P, { updated: new Date().toISOString(), range: [Y0, Y1], months });
status(DIR, "lunar", err ? (n ? true : false) : true, (err ? "일부 실패: " + err + " · " : "") + n + "개 해 준비 (" + Y0 + "~" + Y1 + "년 중)");
