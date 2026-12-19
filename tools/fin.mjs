/* DART 주요 재무계정(fnlttMultiAcnt: 한 번에 100개 회사)을 분기별로 모은다. 하루 한 번만 새로 받는다.
   dart/fin/<종목코드>.json = [[연도, 분기(1~4), 연결/별도("CFS"|"OFS"), {계정명: [당기금액, 누적금액]}], ...]
   분기 1·2·3은 그 분기 3개월 값(손익)·분기말 잔액(재무상태), 4는 사업보고서(1년 전체) 값이다.
   사용법: node fin.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const KEY = process.env.DART_API_KEY;
const OUT = join(process.argv[2] || "out", "dart", "fin"), PREV = join(process.argv[3] || "prev", "dart", "fin");
mkdirSync(OUT, { recursive: true });
if (existsSync(PREV)) for (const f of readdirSync(PREV)) copyFileSync(join(PREV, f), join(OUT, f));
if (!KEY) { console.log("DART_API_KEY 없음: 재무는 건너뜀"); process.exit(0); }
let meta = {}; try { meta = JSON.parse(readFileSync(join(OUT, "meta.json"), "utf8")); } catch (e) {}
const corpsPath = join(process.argv[2] || "out", "dart", "corps.json");
const corps = JSON.parse(readFileSync(corpsPath, "utf8")).list.filter(c => c[3] === "Y" || c[3] === "K");
const byCorp = new Map(corps.map(c => [c[2], c[0]]));
const KEEP = ["매출액", "영업이익", "당기순이익", "자산총계", "부채총계", "자본총계"];
const REP = [["11013", 1], ["11012", 2], ["11014", 3], ["11011", 4]];
const now = new Date(Date.now() + 9 * 3600e3), Y = now.getUTCFullYear();
/* 처음에는 3년치, 그 뒤로는 올해와 작년만 다시 받는다(정정공시 반영). */
const years = [Y - 2, Y - 1, Y];
const per = new Map();
for (const f of readdirSync(OUT)) if (/^[0-9A-Z]{6}\.json$/.test(f)) try { per.set(f.slice(0, 6), JSON.parse(readFileSync(join(OUT, f), "utf8"))); } catch (e) {}
let calls = 0, rows = 0;
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(60000) }); if (r.ok) return await r.json(); console.log("재무 HTTP", r.status, (await r.text()).slice(0, 200)); }
    catch (e) { console.log("재무 요청 오류:", e.name, e.cause ? e.cause.code || e.cause.message : e.message); }
    await new Promise(s => setTimeout(s, 2000 * (i + 1)));
  }
  throw new Error("재무 요청 실패");
}
const codes = corps.map(c => c[2]), BATCH = Number(process.env.FIN_BATCH) || 50, BUDGET = Number(process.env.FIN_BUDGET_MS) || 6 * 60e3;
/* 할 일 = (연도, 분기, 회사 묶음). 한 번 받은 묶음은 meta.done에 적어 두고, 가장 최근 두 보고서만 하루 한 번 다시 받는다. */
if (meta.v !== 2) { meta.done = {}; meta.v = 2; } /* 계정 이름 맞춤을 바꿔서 다시 받음 */
meta.done = meta.done || {};
const due = [];
for (const y of years) for (const [rc, q] of REP) { const d = new Date(Date.UTC(y + (q === 4 ? 1 : 0), q === 4 ? 2 : q * 3 + 1, 15)); if (d <= now) due.push([y, rc, q]); }
const fresh = new Set(due.slice(-2).map(([y, , q]) => y + "-" + q));
const tasks = [];
for (const [y, rc, q] of due.reverse()) for (let i = 0; i < codes.length; i += BATCH) {
  const k = y + "-" + q + "-" + i, t = meta.done[k] || 0;
  if (!t || (fresh.has(y + "-" + q) && Date.now() - t > 20 * 3600e3)) tasks.push([y, rc, q, i, k]);
}
const t0 = Date.now();
async function work([y, rc, q, i, k]) {
  const j = await getJson(`https://opendart.fss.or.kr/api/fnlttMultiAcnt.json?crtfc_key=${KEY}&corp_code=${codes.slice(i, i + BATCH).join(",")}&bsns_year=${y}&reprt_code=${rc}`); calls++;
  if (j.status === "013") { meta.done[k] = Date.now(); return; }
  if (j.status !== "000") throw new Error("fnlttMultiAcnt " + j.status + " " + j.message);
  const got = new Map();
  for (const x of j.list) {
    /* 회사마다 계정 이름이 조금씩 다르다: 당기순이익(손실), 수익(매출액) 등 */
    const nm = x.account_nm.replace(/\s/g, ""), acc = /^(매출액|수익\(매출액\)|영업수익)$/.test(nm) ? "매출액" : /^영업이익/.test(nm) ? "영업이익" : /^당기순이익/.test(nm) ? "당기순이익" : x.account_nm;
    if (!KEEP.includes(acc)) continue; x.account_nm = acc;
    const code = (x.stock_code || "").trim() || byCorp.get(x.corp_code); if (!code) continue;
    const n = s => s && s !== "-" ? Number(String(s).replace(/,/g, "")) : null;
    const g = got.get(code) || {}; (g[x.fs_div] = g[x.fs_div] || {})[x.account_nm] = [n(x.thstrm_amount), n(x.thstrm_add_amount)]; got.set(code, g);
  }
  for (const [code, g] of got) {
    const fs = g.CFS ? "CFS" : "OFS", arr = (per.get(code) || []).filter(r => !(r[0] === y && r[1] === q));
    arr.push([y, q, fs, g[fs]]); arr.sort((a, b) => a[0] - b[0] || a[1] - b[1]); per.set(code, arr.slice(-16)); rows++;
  }
  meta.done[k] = Date.now();
}
let errs = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (tasks.length && Date.now() - t0 < BUDGET && errs < 5) { try { await work(tasks.shift()); } catch (e) { errs++; console.log("재무 오류:", e.message); } }
}));
for (const [code, arr] of per) writeFileSync(join(OUT, code + ".json"), JSON.stringify(arr));
meta.at = Date.now(); writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta));
console.log(`재무: ${calls} calls (${Math.round((Date.now() - t0) / 1000)}초), ${rows} 회사·분기, ${per.size} 회사 파일, 남은 묶음 ${tasks.length}`);
