/* 공매도(종목별): 한국거래소 공매도 종합정보(네이버 증권 '공매도현황'이 띄우는 화면과 같은 자료).
   상장사 전체를 돌아가며 받는다(시간 제한 안에서, 오래된 것부터). 처음엔 1년치, 그 뒤엔 최근 40일만 다시 받아 합친다.
   shorts/<종목코드>.json = [[날짜, 공매도 거래량(주), 공매도 순보유잔고(주, 2거래일 늦게 나옴 → 없으면 null)], ...]
   사용법: node short.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.argv[2] || "out", "shorts"), PREV = join(process.argv[3] || "prev", "shorts");
const BUDGET = Number(process.env.SHORT_BUDGET_MS) || 4 * 60e3;
mkdirSync(OUT, { recursive: true });
if (existsSync(PREV)) for (const f of readdirSync(PREV)) copyFileSync(join(PREV, f), join(OUT, f));
const corpsPath = [join(process.argv[2] || "out", "dart", "corps.json"), join(process.argv[3] || "prev", "dart", "corps.json")].find(existsSync);
if (!corpsPath) { console.log("종목 목록 없음"); process.exit(0); }
const codes = JSON.parse(readFileSync(corpsPath, "utf8")).list.filter(c => (c[3] === "Y" || c[3] === "K") && /^\d{6}$/.test(c[0])).map(c => c[0]);
let meta = {}; try { meta = JSON.parse(readFileSync(join(OUT, "meta.json"), "utf8")); } catch (e) {}
/* 보통주 ISIN = KR7 + 종목코드 + 00 + 검사숫자 */
const isin = code => { const b = "KR7" + code + "00", s = [...b].map(c => /[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c).join(""); let sum = 0; [...s].reverse().forEach((d, i) => { let n = +d; if (i % 2 === 0) { n *= 2; if (n > 9) n -= 9; } sum += n; }); return b + ((10 - sum % 10) % 10); };
const UA = "Mozilla/5.0 (compatible; nori-econ/1.0)", LOADER = "https://data.krx.co.kr/comm/srt/srtLoader/index.cmd?screenId=MDCSTAT300&isuCd=";
const kst = d => new Date(d + 9 * 3600e3).toISOString().slice(0, 10);
const today = kst(Date.now()), cut = kst(Date.now() - 370 * 86400e3);
let cookie = "";
try { const r = await fetch(LOADER + "005930", { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) }); cookie = (r.headers.getSetCookie?.() || []).map(c => c.split(";")[0]).join("; "); await r.text(); } catch (e) { console.log("공매도 화면 열기 실패:", e.message); }
const n = s => { const v = String(s ?? "").replace(/,/g, ""); return v === "" || v === "-" ? null : Number(v); };
async function one(code) {
  const f = join(OUT, code + ".json"); let old = []; try { old = JSON.parse(readFileSync(f, "utf8")); } catch (e) {}
  const from = old.length ? kst(Date.now() - 40 * 86400e3) : cut;
  const body = new URLSearchParams({ locale: "ko_KR", isuCd: isin(code), strtDd: from.replace(/-/g, ""), endDd: today.replace(/-/g, ""), share: "1", money: "1", csvxls_isNo: "false" });
  const r = await fetch("https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd?bld=dbms/MDC_OUT/STAT/srt/MDCSTAT30001_OUT", { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "X-Requested-With": "XMLHttpRequest", Referer: LOADER + code, Cookie: cookie }, body, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const list = (await r.json()).OutBlock_1 || [];
  const m = new Map(old.map(x => [x[0], x]));
  for (const x of list) { const d = String(x.TRD_DD || "").replace(/\//g, "-"); if (d.length === 10) m.set(d, [d, n(x.CVSRTSELL_TRDVOL), n(x.STR_CONST_VAL1)]); }
  const out = [...m.values()].filter(x => x[0] >= cut).sort((a, b) => a[0] < b[0] ? -1 : 1);
  if (out.length) writeFileSync(f, JSON.stringify(out));
  meta[code] = Date.now(); return list.length;
}
const todo = codes.sort((a, b) => (meta[a] || 0) - (meta[b] || 0)).filter(c => Date.now() - (meta[c] || 0) > 6 * 3600e3);
const t0 = Date.now(); let ok = 0, fail = 0, empty = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (todo.length && Date.now() - t0 < BUDGET && fail < 30) { const c = todo.shift(); try { if (!(await one(c))) empty++; ok++; } catch (e) { fail++; if (fail < 4) console.log("실패", c, e.message); meta[c] = Date.now() - 5 * 3600e3; } }
}));
writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta));
console.log(`공매도: ${ok}종목 받음(빈 자료 ${empty}), 실패 ${fail}, 남은 ${todo.length}, ${Math.round((Date.now() - t0) / 1000)}초`);
