/* 관심종목 알림 보내기 (GitHub Actions, 경제 지표 모으기 안에서 20분~2시간마다).
   - 설정은 앱이 만든 Google 시트 '노비서 종목 알림'(링크가 있는 사람 보기)의 config!A1 JSON 한 칸에 있다.
     시트 id는 저장소 Secret ALERT_SHEET (공개 저장소라 로그에 찍지 않는다).
     { v:1, vapid:{pub,priv}, subs:[{id, ep:{endpoint,keys}, at}], stocks:[{c:종목코드, n:이름, up:이상가, dn:이하가, disc:"major"|"all"|""}] }
   - 휴대폰 알림은 웹 푸시(VAPID)로 보낸다. 앱이 닫혀 있어도 휴대폰에 뜬다.
   - 보낸 기록은 econ-data의 alerts/state.json에 해시로만 남긴다(종목·가격이 공개 저장소에 드러나지 않게).
   - alerts/status.json: 앱이 '연결됨'을 보여 주려고 읽는다. 시트 id의 해시 앞 12자리만 적는다.
   사용법: node alerts.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";

const OUTR = process.argv[2] || "out", PREVR = process.argv[3] || "prev";
const OUT = join(OUTR, "alerts"), PREV = join(PREVR, "alerts");
mkdirSync(OUT, { recursive: true });
const SHEET = (process.env.ALERT_SHEET || "").trim();
const APP = "https://devdong95-bit.github.io/nori-app/";
const H = { "User-Agent": "Mozilla/5.0 (compatible; nori-econ/1.0)", Accept: "application/json" };
const h = s => createHash("sha256").update(String(s)).digest("hex").slice(0, 16);
const kst = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString();
const today = kst().slice(0, 10), yday = kst(Date.now() - 86400e3).slice(0, 10);
const readJ = p => { try { return JSON.parse(readFileSync(p, "utf8")); } catch (e) { return null; } };
const won = n => Math.round(n).toLocaleString("ko-KR") + "원";

const state = readJ(join(PREV, "state.json")) || { sent: {} };
if (!state.sent || typeof state.sent !== "object") state.sent = {};
for (const [k, t] of Object.entries(state.sent)) if (Date.now() - t > 10 * 86400e3) delete state.sent[k];
const status = { at: Date.now(), sheet: "", ok: false, stocks: 0, subs: 0, sent: 0, dead: [], err: "" };
const save = () => { writeFileSync(join(OUT, "state.json"), JSON.stringify(state)); writeFileSync(join(OUT, "status.json"), JSON.stringify(status)); };

/* CSV 첫 칸만 꺼낸다(따옴표 안의 "" 는 " 하나). */
function firstCell(csv) {
  if (!csv.startsWith('"')) return csv.split(/[,\r\n]/)[0];
  let out = "";
  for (let i = 1; i < csv.length; i++) {
    if (csv[i] === '"') { if (csv[i + 1] === '"') { out += '"'; i++; } else break; }
    else out += csv[i];
  }
  return out;
}

/* 지금 가격: 네이버 증권 모바일 API → 안 되면 이번 실행에서 모은 분봉·일별 종가 */
async function priceOf(code) {
  try {
    const r = await fetch(`https://m.stock.naver.com/api/stock/${code}/basic`, { headers: H, signal: AbortSignal.timeout(15000) });
    if (r.ok) {
      const j = await r.json();
      const p = Number(String(j.closePrice || "").replace(/,/g, ""));
      if (p > 0) {
        const t = String(j.localTradedAt || "");
        return { p, d: /^\d{4}-\d\d-\d\d/.test(t) ? t.slice(0, 10) : today, pct: Number(j.fluctuationsRatio) || null };
      }
    }
  } catch (e) {}
  for (const root of [OUTR, PREVR]) {
    const it = readJ(join(root, "intraday", code + ".json"));
    if (it && Array.isArray(it.t) && it.t.length) return { p: it.t[it.t.length - 1][1], d: it.d, pct: null };
  }
  for (const root of [OUTR, PREVR]) {
    const px = readJ(join(root, "prices", code + ".json"));
    if (Array.isArray(px) && px.length) { const [d, p] = px[px.length - 1]; return { p, d, pct: null }; }
  }
  return null;
}

/* 큰 공시(주요 공시만 고른 경우): 주가에 크게 영향을 주는 보고서 */
const MAJOR = /주요사항|유상증자|무상증자|감자|합병|분할|자기주식|자사주|최대주주|단일판매|공급계약|잠정|영업실적|매출액또는손익|배당|전환사채|신주인수권|교환사채|소송|횡령|배임|거래정지|매매거래|상장폐지|관리종목|불성실|조회공시|투자판단|타법인주식|영업정지|회생|부도|해산|자산양수도|영업양수도|공개매수/;

async function main() {
  if (!SHEET) { console.log("ALERT_SHEET 없음: 알림은 건너뜀"); return; }
  status.sheet = h("nori-alert:" + SHEET).slice(0, 12);
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(SHEET)}/export?format=csv&gid=0`, { signal: AbortSignal.timeout(30000), redirect: "follow" });
  if (!r.ok) throw new Error("시트 HTTP " + r.status + " (시트가 '링크가 있는 모든 사용자'로 공유됐는지 확인)");
  const cfg = JSON.parse(firstCell((await r.text()).replace(/^\uFEFF/, "")) || "{}");
  if (!cfg || !cfg.vapid || !cfg.vapid.pub || !cfg.vapid.priv) throw new Error("설정에 VAPID 키가 없음");
  const subs = (Array.isArray(cfg.subs) ? cfg.subs : []).filter(s => s && s.ep && s.ep.endpoint && s.ep.keys);
  const stocks = (Array.isArray(cfg.stocks) ? cfg.stocks : []).filter(s => s && /^[0-9A-Z]{6}$/.test(s.c)).slice(0, 60);
  status.stocks = stocks.length; status.subs = subs.length;
  const webpush = createRequire("/tmp/wp/")("web-push");
  webpush.setVapidDetails(APP, cfg.vapid.pub, cfg.vapid.priv);

  const msgs = []; // {key, title, body, url, tag}
  /* 새로 연결된 기기에는 한 번 인사 알림을 보낸다. */
  const hello = new Set();
  for (const s of subs) { const k = "hi:" + h(SHEET + s.ep.endpoint); if (!state.sent[k]) hello.add(s.ep.endpoint), state.sent[k] = Date.now(); }

  for (const s of stocks) {
    const name = String(s.n || s.c).slice(0, 40), up = Number(s.up) || 0, dn = Number(s.dn) || 0;
    if (up || dn) {
      const q = await priceOf(s.c);
      if (q) {
        const pct = q.pct != null ? ` (${q.pct > 0 ? "+" : ""}${q.pct.toFixed(2)}%)` : "";
        if (up && q.p >= up) msgs.push({ key: "up:" + h([SHEET, s.c, up, q.d].join("|")), title: `📈 ${name} ${won(up)} 이상`, body: `지금 ${won(q.p)}${pct} · 알림 기준 ${won(up)} 이상`, tag: "px-" + s.c, url: APP + "?wl=" + s.c });
        if (dn && q.p <= dn) msgs.push({ key: "dn:" + h([SHEET, s.c, dn, q.d].join("|")), title: `📉 ${name} ${won(dn)} 이하`, body: `지금 ${won(q.p)}${pct} · 알림 기준 ${won(dn)} 이하`, tag: "px-" + s.c, url: APP + "?wl=" + s.c });
      } else console.log("가격 못 받음 (종목 1개)");
    }
    if (s.disc === "major" || s.disc === "all") {
      const rows = readJ(join(OUTR, "dart", s.c + ".json")) || readJ(join(PREVR, "dart", s.c + ".json")) || [];
      for (const row of rows) {
        const [d, title, rcp] = row || [];
        if (!rcp || !(d >= yday)) continue;
        if (s.disc === "major" && !MAJOR.test(String(title).replace(/\s/g, ""))) continue;
        msgs.push({ key: "ds:" + h(SHEET + rcp), title: `📢 ${name} 공시`, body: String(title).replace(/\s+/g, " ").trim().slice(0, 120), tag: "ds-" + rcp, url: APP + "?wl=" + s.c + "&sub=disc" });
      }
    }
  }
  const fresh = msgs.filter(m => !state.sent[m.key]).slice(0, 20);
  const send = async (s, m) => {
    try { await webpush.sendNotification(s.ep, JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }), { TTL: 6 * 3600, urgency: "high" }); return true; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { if (!status.dead.includes(s.id)) status.dead.push(String(s.id || "").slice(0, 40)); } else console.log("보내기 실패", e.statusCode || e.message); return false; }
  };
  for (const s of subs) if (hello.has(s.ep.endpoint)) await send(s, { title: "🔔 노비서 종목 알림 연결됨", body: "관심종목 가격·공시 알림을 이 기기로 보내 드릴게요.", url: APP + "?go=settings", tag: "hello" });
  for (const m of fresh) {
    let ok = false;
    for (const s of subs) ok = (await send(s, m)) || ok;
    if (ok || !subs.length) state.sent[m.key] = Date.now();
    if (ok) status.sent++;
  }
  status.ok = true;
  console.log(`알림 확인: 종목 ${stocks.length}, 기기 ${subs.length}, 보냄 ${status.sent}, 끊긴 기기 ${status.dead.length}`);
}

try { await main(); } catch (e) { status.err = String(e.message || e).slice(0, 200); console.log("알림 오류:", status.err); }
save();
