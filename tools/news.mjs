/* 컨센서스 뉴스 모으기: Google 뉴스 RSS에서 컨센서스·실적 전망 기사를 모은다(두 시간에 한 번).
   앱은 관심종목 이름이 제목에 든 기사만 골라 보여 주고, 기사에서 숫자(조·억원, 목표주가)를 발췌한다.
   news/consensus.json = { at, items: [[날짜, 제목, 링크, 언론사, 요약]] } (최근 120일)
   사용법: node news.mjs <출력폴더> <지난자료폴더> */
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const OUT = join(process.argv[2] || "out", "news"), PREV = join(process.argv[3] || "prev", "news", "consensus.json");
mkdirSync(OUT, { recursive: true });
let old = { at: 0, items: [] }; try { if (existsSync(PREV)) old = JSON.parse(readFileSync(PREV, "utf8")); } catch (e) {}
if (Date.now() - old.at < 100 * 60e3) { writeFileSync(join(OUT, "consensus.json"), JSON.stringify(old)); console.log("뉴스: 최근에 받음"); process.exit(0); }
const Q = ["컨센서스 영업이익", "컨센서스 매출", "실적 컨센서스", "시장 전망치 영업이익", "증권가 실적 전망", "어닝 서프라이즈", "어닝 쇼크", "목표주가 상향", "목표주가 하향", "잠정실적 영업이익"];
const dec = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? dec(m[1]) : ""; };
const map = new Map(old.items.map(r => [r[2], r]));
let got = 0, fail = 0;
for (const q of Q) {
  try {
    const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:7d")}&hl=ko&gl=KR&ceid=KR:ko`, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const xml = await r.text();
    for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const it = m[1], link = tag(it, "link"), src = tag(it, "source");
      let title = tag(it, "title"); if (src && title.endsWith(" - " + src)) title = title.slice(0, -(src.length + 3));
      const d = new Date(tag(it, "pubDate")); if (!link || isNaN(d)) continue;
      const day = new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
      if (!map.has(link)) got++;
      map.set(link, [day, title, link, src, ""]);
    }
  } catch (e) { fail++; console.log("뉴스 실패:", q, e.message); }
  await new Promise(s => setTimeout(s, 800));
}
const cut = new Date(Date.now() - 120 * 86400e3).toISOString().slice(0, 10);
const items = [...map.values()].filter(r => r[0] >= cut).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 8000);
writeFileSync(join(OUT, "consensus.json"), JSON.stringify({ at: fail === Q.length ? old.at : Date.now(), items }));
console.log(`뉴스: 새 기사 ${got}건, 전체 ${items.length}건, 실패 ${fail}`);
