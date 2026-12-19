/* DART 공시 모으기 (GitHub Actions). 인증키는 저장소 Secret DART_API_KEY.
   - dart/corps.json: 상장사 목록 [[종목코드, 회사명, 고유번호, 시장(Y 코스피·K 코스닥)]] (하루 한 번 새로 받음)
   - dart/<종목코드>.json: 그 회사의 최근 90일 공시 [[접수일, 보고서명, 접수번호, 제출인, 비고]]
   앱의 관심종목은 사용자의 Google 드라이브에만 있어서, 여기서는 상장사 전체 공시를 회사별 파일로 나눠 둔다.
   사용법: node dart.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

const KEY = process.env.DART_API_KEY;
const OUT = join(process.argv[2] || "out", "dart"), PREV = join(process.argv[3] || "prev", "dart");
if (!KEY) { console.log("DART_API_KEY 없음: 공시는 건너뜀"); process.exit(0); }
mkdirSync(OUT, { recursive: true });
const API = "https://opendart.fss.or.kr/api/";
const KEEP_DAYS = 90;
const kst = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const ymd = s => s.replace(/-/g, "");

async function getJson(path) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(API + path + (path.includes("?") ? "&" : "?") + "crtfc_key=" + KEY, { signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
      if (r.status < 500) throw new Error("HTTP " + r.status);
    } catch (e) { if (i === 2) throw e; }
    await new Promise(s => setTimeout(s, 2000 * (i + 1)));
  }
}

/* 1) 상장사 목록 */
let corps = null;
const prevCorps = join(PREV, "corps.json");
if (existsSync(prevCorps) && Date.now() - JSON.parse(readFileSync(prevCorps, "utf8")).at < 20 * 3600e3) corps = JSON.parse(readFileSync(prevCorps, "utf8"));
if (!corps) {
  const r = await fetch(API + "corpCode.xml?crtfc_key=" + KEY, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error("corpCode HTTP " + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf[0] !== 0x50) throw new Error("corpCode: zip이 아님 " + buf.slice(0, 200).toString());
  writeFileSync("/tmp/corp.zip", buf);
  const xml = execFileSync("unzip", ["-p", "/tmp/corp.zip"], { maxBuffer: 1 << 28 }).toString("utf8");
  const list = [];
  for (const m of xml.matchAll(/<list>([\s\S]*?)<\/list>/g)) {
    const g = t => ((m[1].match(new RegExp(`<${t}>([^<]*)</${t}>`)) || [])[1] || "").trim();
    const sc = g("stock_code"); if (!/^[0-9A-Z]{6}$/.test(sc)) continue;
    list.push([sc, g("corp_name"), g("corp_code"), ""]);
  }
  /* 시장 구분(Y/K)은 목록에 없어서, 지난 목록에서 이어 받는다. */
  try { const pm = new Map(JSON.parse(readFileSync(prevCorps, "utf8")).list.map(c => [c[2], c[3]])); for (const c of list) c[3] = pm.get(c[2]) || ""; } catch (e) {}
  corps = { at: Date.now(), list };
}
const byCorp = new Map(corps.list.map(c => [c[2], c]));

/* 2) 공시: 지난 자료가 있으면 최근 4일만, 없으면 90일치를 받는다. */
const per = new Map(); // 종목코드 -> Map(접수번호 -> 행)
if (existsSync(PREV)) for (const f of readdirSync(PREV)) {
  if (!/^[0-9A-Z]{6}\.json$/.test(f)) continue;
  try { per.set(f.slice(0, 6), new Map(JSON.parse(readFileSync(join(PREV, f), "utf8")).map(r => [r[2], r]))); } catch (e) {}
}
const back = per.size ? 4 : KEEP_DAYS - 1;
const end = kst(), start = kst(Date.now() - back * 86400e3);
let calls = 0, got = 0;
for (const cls of ["Y", "K"]) {
  for (let page = 1, total = 1; page <= total; page++) {
    const j = await getJson(`list.json?bgn_de=${ymd(start)}&end_de=${ymd(end)}&corp_cls=${cls}&page_no=${page}&page_count=100`); calls++;
    if (j.status === "013") break;
    if (j.status !== "000") throw new Error("list " + j.status + " " + j.message);
    total = j.total_page;
    for (const x of j.list) {
      const sc = (x.stock_code || "").trim() || (byCorp.get(x.corp_code) || [])[0]; if (!sc) continue;
      const c = byCorp.get(x.corp_code); if (c) c[3] = cls;
      if (!per.has(sc)) per.set(sc, new Map());
      const d = x.rcept_dt; per.get(sc).set(x.rcept_no, [d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8), x.report_nm.replace(/\s+/g, " ").trim(), x.rcept_no, x.flr_nm, x.rm || ""]);
      got++;
    }
  }
}
/* 시장 구분은 지난 목록에서 이어 받는다. */
const cut = kst(Date.now() - KEEP_DAYS * 86400e3);
let files = 0;
for (const [sc, m] of per) {
  const rows = [...m.values()].filter(r => r[0] >= cut).sort((a, b) => a[2] < b[2] ? 1 : -1);
  if (!rows.length) continue;
  writeFileSync(join(OUT, sc + ".json"), JSON.stringify(rows)); files++;
}
writeFileSync(join(OUT, "corps.json"), JSON.stringify(corps));
writeFileSync(join(OUT, "meta.json"), JSON.stringify({ updated: new Date().toISOString(), from: start, to: end, files }));
console.log(`dart ok: ${calls} calls, ${got} rows (${start}~${end}), ${files} company files, ${corps.list.length} corps`);
