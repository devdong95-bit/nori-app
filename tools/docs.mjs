/* 공시 핵심 요약 (규칙 기반, 무료): DART 원문(document.xml)의 표에서 금액·비율·상대방 같은 핵심 항목을 뽑아 몇 줄로 정리한다.
   docs/<종목코드>.json = { 접수번호: [요약 줄, ...] } (최근 60일)
   한 번에 MAX개까지, 아직 요약하지 않은 최근 공시부터. 요약할 거리가 없으면 빈 배열(다시 받지 않음).
   사용법: node docs.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
const KEY = process.env.DART_API_KEY, MAX = Number(process.env.DOCS_PER_RUN) || 500;
const ROOT = process.argv[2] || "out", OUT = join(ROOT, "docs"), PREV = join(process.argv[3] || "prev", "docs");
mkdirSync(OUT, { recursive: true });
const keepFrom = new Date(Date.now() + 9 * 3600e3 - 60 * 86400e3).toISOString().slice(0, 10);
const backFrom = new Date(Date.now() + 9 * 3600e3 - 14 * 86400e3).toISOString().slice(0, 10);
/* 지난 요약 */
const per = new Map();
const VER = "v2"; /* 요약 규칙을 바꾸면 올려서 다시 만든다 */
if (existsSync(join(PREV, VER))) for (const f of readdirSync(PREV)) if (/^[0-9A-Z]{6}\.json$/.test(f)) try { per.set(f.slice(0, 6), JSON.parse(readFileSync(join(PREV, f), "utf8"))); } catch (e) {}
/* 이번 공시 목록(dart/<code>.json)에서 할 일 고르기 */
const DD = join(ROOT, "dart"), todo = [], alive = new Map();
for (const f of readdirSync(DD)) {
  if (!/^[0-9A-Z]{6}\.json$/.test(f)) continue;
  const code = f.slice(0, 6), rows = JSON.parse(readFileSync(join(DD, f), "utf8")), have = per.get(code) || {};
  alive.set(code, new Set(rows.filter(r => r[0] >= keepFrom).map(r => r[2])));
  for (const r of rows) if (r[0] >= backFrom && !(r[2] in have)) todo.push([code, r]);
}
todo.sort((a, b) => a[1][2] < b[1][2] ? 1 : -1);
const strip = s => s.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
function tables(xml) {
  const rows = [];
  for (const tr of xml.matchAll(/<TR[^>]*>([\s\S]*?)<\/TR>/gi)) {
    const cells = [...tr[1].matchAll(/<(TD|TH|TE|TU)[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => strip(m[2])).filter(c => c !== "");
    if (cells.length) rows.push(cells);
  }
  return rows;
}
const num = s => s && /[0-9]/.test(s) ? s : null;
/* 표에서 라벨(re)이 있는 줄을 찾아 값(그 줄의 마지막 칸)을 돌려준다. skip이면 그 칸 자체가 라벨만 있는 줄은 넘김. */
function pick(rows, re, opt = {}) {
  for (const r of rows) {
    const i = r.findIndex(c => c.length <= 40 && re.test(c)); if (i < 0) continue;
    const v = opt.col != null ? r[opt.col] : r.slice(i + 1).filter(c => c && c !== "-").at(-1);
    /* 정정 공시의 '정정전 정정후' 표처럼 한 칸에 숫자가 여러 개면 건너뛴다. */
    if (v && opt.num && /\d[\d,.]*\s+[\d,.]*\d/.test(v)) continue;
    if (v && !re.test(v) && (!opt.num || num(v))) return v.length > 90 ? v.slice(0, 88) + "…" : v;
  }
  return null;
}
function rowOf(rows, re) { return rows.find(r => re.test(r[0]) || (r[1] && re.test(r[1]))); }
const won = v => { if (!v) return v; if (!/^-?[\d,]+(\.\d+)?\s*원?$/.test(v.trim())) return v; const n = Number(v.replace(/[^0-9.-]/g, "")); if (!isFinite(n)) return v; const a = Math.abs(n); return (n < 0 ? "−" : "") + (a >= 1e12 ? (a / 1e12).toFixed(2).replace(/\.?0+$/, "") + "조원" : a >= 1e8 ? Math.round(a / 1e8).toLocaleString("ko-KR") + "억원" : a >= 1e4 ? Math.round(a / 1e4).toLocaleString("ko-KR") + "만원" : a.toLocaleString("ko-KR") + "원"); };
const L = (label, v, f) => v ? label + ": " + (f ? f(v) : v) : null;
const RULES = [
  [/단일판매|공급계약/, rows => [L("계약", pick(rows, /계약명|체결계약명|판매ㆍ공급계약 내용|계약내용/)), L("금액", pick(rows, /계약금액|확정계약금액|총\s*계약금액/, { num: 1 }), won), L("매출액 대비", pick(rows, /매출액\s*대비/, { num: 1 }), v => v.replace(/\s/g, "") + (/%$/.test(v) ? "" : "%")), L("상대방", pick(rows, /계약상대/)), L("기간", [pick(rows, /시작일/), pick(rows, /종료일/)].filter(Boolean).join(" ~ ") || null)]],
  [/잠정\)?\s*실적|영업\(잠정\)/, rows => {
    const out = [];
    for (const [k, re] of [["매출액", /^매출액$/], ["영업이익", /^영업이익$/], ["순이익", /^(당기순이익|지배기업\s*소유주지분\s*순이익)$/]]) {
      const r = rows.find(r => r.some(c => re.test(c.replace(/\s/g, "")))); if (!r) continue;
      const i = r.findIndex(c => re.test(c.replace(/\s/g, ""))), v = r.slice(i + 1).filter(c => /[0-9]/.test(c));
      if (!v.length) continue;
      const pc = v.find(c => /%$/.test(c)) || (v.length >= 3 ? v[2] : null);
      out.push(k + ": " + v[0] + (/억|백만|천원/.test(v[0]) ? "" : "") + (pc ? " (전년 동기 대비 " + pc.replace(/\s/g, "") + (/%$/.test(pc) ? "" : "%") + ")" : ""));
    }
    const unit = pick(rows, /단위/); if (out.length && unit) out.push("단위: " + unit.replace(/[()]/g, ""));
    return out;
  }],
  [/배당/, rows => [L("1주당 배당금", pick(rows, /1주당\s*배당금|주당\s*배당금/, { num: 1 })), L("시가배당률", pick(rows, /시가배당율|시가배당률/, { num: 1 })), L("배당금총액", pick(rows, /배당금총액/, { num: 1 }), won), L("기준일", pick(rows, /배당기준일|기준일/, { num: 1 })), L("지급 예정", pick(rows, /지급\s*예정/, { num: 1 }))]],
  [/자기주식.*(취득|처분)|자사주/, rows => [L("주식 수", pick(rows, /(취득|처분)예정주식|보통주식/, { num: 1 })), L("금액", pick(rows, /(취득|처분)예정금액|예정금액/, { num: 1 }), won), L("기간", [pick(rows, /시작일/), pick(rows, /종료일/)].filter(Boolean).join(" ~ ") || null), L("목적", pick(rows, /(취득|처분)\s*목적/)), L("방법", pick(rows, /(취득|처분)\s*방법/))]],
  [/유상증자|무상증자/, rows => [L("새로 발행할 주식", pick(rows, /신주의\s*종류와\s*수|보통주식/, { num: 1 })), L("자금 목적", ["시설", "영업양수", "운영", "채무상환", "타법인", "기타"].map(k => { const v = pick(rows, new RegExp(k + ".*자금"), { num: 1 }); return v && v !== "0" ? k + " " + won(v) : null; }).filter(Boolean).join(", ") || null), L("방식", pick(rows, /증자방식|배정방법/)), L("발행가", pick(rows, /(확정|예정)\s*발행가|발행가액/, { num: 1 }))]],
  [/타법인주식|출자증권/, rows => [L("대상 회사", pick(rows, /회사명|발행회사/)), L("취득 금액", pick(rows, /취득금액|취득가액/, { num: 1 }), won), L("취득 후 지분", pick(rows, /지분비율/, { num: 1 })), L("목적", pick(rows, /취득목적/))]],
  [/대량보유/, rows => { const r = rows.filter(r => /직전\s*보고서|이번\s*보고서/.test(r[0])); return [L("보고자", pick(rows, /보고자|성명\(명칭\)/)), ...r.slice(0, 2).map(x => x[0].replace(/\s/g, "") + ": 보유비율 " + (x.filter(c => /%|\./.test(c)).at(-1) || x.at(-1))), L("보유 목적", pick(rows, /보유목적/))]; }],
  [/소유상황보고서|특정증권등소유/, rows => [L("보고자", pick(rows, /성명/)), L("관계", pick(rows, /임원\s*\(?등기|직위|관계/)), L("변동", pick(rows, /증\s*감|변동\s*수량/, { num: 1 })), L("변동 사유", pick(rows, /변동\s*사유|보고사유/))]],
  [/최대주주/, rows => [L("변동 사유", pick(rows, /변동\s*사유|변동원인/)), L("변동 후 지분", pick(rows, /변동\s*후|지분율/, { num: 1 }))]],
  [/합병|분할/, rows => [L("상대 회사", pick(rows, /상대회사|합병상대|회사명/)), L("비율", pick(rows, /(합병|분할)비율/)), L("목적", pick(rows, /목적/)), L("기일", pick(rows, /(합병|분할)기일/, { num: 1 }))]],
  [/사채|전환청구|신주인수권/, rows => [L("금액", pick(rows, /사채의\s*권면|권면\(전자등록\)총액|발행총액|청구금액/, { num: 1 }), won), L("전환가", pick(rows, /전환가액|행사가액/, { num: 1 })), L("이자율", pick(rows, /표면이자율|만기이자율/, { num: 1 }))]],
];
const GENERIC = /(금액|비율|목적|사유|내용|상대|가액|수량|일자|결정일)$/;
function summarize(title, rows) {
  /* 정정 공시는 맨 위에 정정 사유 한 줄 */
  const fix = /정정/.test(title) ? pick(rows, /정정사유|정정\s*사유/) : null, pre = fix ? ["정정 사유: " + fix] : [];
  for (const [re, f] of RULES) if (re.test(title)) { const s = f(rows).filter(Boolean); if (s.length) return [...pre, ...s].slice(0, 6); break; }
  /* 정기보고서 등은 요약하지 않는다(제목으로 충분). 그 밖에는 눈에 띄는 항목 몇 개. */
  if (/사업보고서|반기보고서|분기보고서|감사보고서/.test(title)) return pre;
  const out = [];
  for (const r of rows) {
    if (r.length < 2 || r[0].length > 24) continue;
    const k = r[0].replace(/^[\d가-하]+[.)]\s*/, ""), v = r.at(-1);
    if (/정정(일자|사유)/.test(k) || !GENERIC.test(k.replace(/\s/g, "")) || v === r[0] || v === "-") continue;
    if (!/[0-9]/.test(v) && v.length < 8 && /^(비고|소유주식|비율|발행총액|결정내용|수량|구분)/.test(v)) continue;
    out.push(k + ": " + (/금액|가액/.test(k) ? won(v) : v.length > 80 ? v.slice(0, 78) + "…" : v));
    if (out.length >= 4) break;
  }
  return [...pre, ...out];
}
if (!KEY) { console.log("DART_API_KEY 없음"); }
let done = 0, fail = 0, samples = 0;
const queue = todo.slice(0, KEY ? MAX : 0);
async function one([code, r]) {
  try {
    const res = await fetch(`https://opendart.fss.or.kr/api/document.xml?crtfc_key=${KEY}&rcept_no=${r[2]}`, { signal: AbortSignal.timeout(30000) });
    const buf = Buffer.from(await res.arrayBuffer());
    let s = [];
    if (buf[0] === 0x50) {
      const f = `/tmp/doc-${r[2]}.zip`; writeFileSync(f, buf);
      let xml = execFileSync("unzip", ["-p", f], { maxBuffer: 1 << 27 }).toString("utf8");
      const rows = tables(xml.slice(0, 600000));
      s = summarize(r[1], rows);
      if (process.env.DOCS_SAMPLES_OFF && samples < 12 && /공급계약|잠정|배당|자기주식|대량보유|소유상황/.test(r[1])) { samples++; mkdirSync(join(OUT, "_samples"), { recursive: true }); writeFileSync(join(OUT, "_samples", r[2] + ".json"), JSON.stringify({ title: r[1], s, rows: rows.slice(0, 80) })); }
    } else { const t = buf.toString("utf8"); if (/"status":"0(20|800)"/.test(t)) throw new Error("한도 " + t.slice(0, 80)); }
    const m = per.get(code) || {}; m[r[2]] = s; per.set(code, m); done++;
  } catch (e) { fail++; if (/한도/.test(e.message)) queue.length = 0; }
}
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await one(queue.shift()); }));
let files = 0; writeFileSync(join(OUT, VER), "");
for (const [code, m] of per) {
  const keep = alive.get(code); if (!keep) continue;
  const o = {}; for (const k in m) if (keep.has(k)) o[k] = m[k];
  if (Object.keys(o).length) { writeFileSync(join(OUT, code + ".json"), JSON.stringify(o)); files++; }
}
console.log(`공시 요약: ${done}건 새로, 실패 ${fail}, 남은 할 일 ${Math.max(0, todo.length - done - fail)}, 회사 파일 ${files}`);
