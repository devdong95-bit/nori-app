/* 공공 API 자료 모으기 공통: 키 처리, JSON 받기, 파일 읽고 쓰기 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";

/* 공공데이터포털 키는 '일반 인증키(Decoding)'를 넣는 것이 원칙. Encoding 키(% 포함)를 넣어도 그대로 쓴다. */
export function dataKey() {
  const k = (process.env.DATA_GO_KR_KEY || "").trim();
  return k ? (k.includes("%") ? k : encodeURIComponent(k)) : "";
}
export async function getJson(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "nori-pub/1.0" }, signal: AbortSignal.timeout(25000) });
      const t = await r.text();
      if (!r.ok) throw new Error("HTTP " + r.status + " " + t.slice(0, 120));
      /* 공공데이터포털은 키 오류 등을 XML로 돌려준다 */
      if (/^\s*</.test(t)) { const m = t.match(/<(returnAuthMsg|errMsg|resultMsg)>([^<]*)</); throw new Error("XML 응답: " + (m ? m[2] : t.slice(0, 120))); }
      return JSON.parse(t);
    } catch (e) { last = e; if (/SERVICE_KEY|인증|AUTH|등록되지/.test(String(e.message))) break; }
    await new Promise(s => setTimeout(s, 1500 * (i + 1)));
  }
  throw last;
}
export function readJson(p, d = null) { try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d; } catch (e) { return d; } }
export function writeJson(p, v) { writeFileSync(p, JSON.stringify(v)); }
/* 공공데이터포털 응답에서 item 배열 꺼내기 (하나면 객체로 오는 경우 포함) */
export function items(j) {
  const b = j && j.response && j.response.body; const h = j && j.response && j.response.header;
  if (h && h.resultCode && !["00", "0", "INFO-000"].includes(String(h.resultCode)) && String(h.resultCode) !== "03") throw new Error("결과 코드 " + h.resultCode + " " + (h.resultMsg || ""));
  const it = b && b.items && (b.items.item !== undefined ? b.items.item : b.items);
  return it == null || it === "" ? [] : Array.isArray(it) ? it : [it];
}
/* 한국 시각 */
export const kst = (t = Date.now()) => new Date(t + 9 * 3600e3);
export const kDay = (t) => kst(t).toISOString().slice(0, 10);
export const pad = n => String(n).padStart(2, "0");
/* 상태 파일(status.json)에 이 항목의 결과를 남긴다: 앱 설정의 'API 목록'이 읽는다 */
export function status(dir, id, ok, msg) {
  const p = dir + "/status.json", s = readJson(p, {});
  const now = new Date().toISOString(), prev = s[id] || {};
  s[id] = { ok: ok === true ? 1 : ok === "skip" ? 0 : -1, msg: String(msg || "").slice(0, 200), at: now, okAt: ok === true ? now : prev.okAt || "" };
  writeJson(p, s);
}
