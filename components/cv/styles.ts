// Styles for the CV page. The control panel follows the site theme (var(--...)); the sheet is paper.
//
// The sheet is laid out at true A4 size in points, on screen and in print alike, so the engine can
// measure it and know how many pages it will take. On a wide screen it is enlarged with `zoom`;
// in a narrow column (a phone) the container rules at the end fold it into one column.
import { TEMPLATES } from "./looks";

/** Page margins depend on the template: a bleed header runs to the top edge of page one. */
export const pageCss = (template: string, name: string) => `
@page{size:A4;margin:12mm 0 13mm;@bottom-center{content:"${name} · Curriculum Vitae · " counter(page) " / " counter(pages);font:7pt Inter,Arial,sans-serif;color:#5b6472}}
${TEMPLATES[template].bleed ? "@page:first{margin-top:0}" : ""}`;

export const CSS = `
.cve{max-width:1340px;margin:0 auto;display:grid;grid-template-columns:minmax(0,330px) minmax(0,1fr);grid-template-rows:auto 1fr;gap:20px 24px;align-items:start;font-family:'Inter',-apple-system,'Segoe UI',Arial,sans-serif}
.cve-looks{grid-column:2;grid-row:1;min-width:0}
.cve-ctrl{grid-column:1;grid-row:1/3}
.cve-stage{grid-column:2;grid-row:2;min-width:0}
@media(max-width:940px){.cve{grid-template-columns:minmax(0,1fr);grid-template-rows:none}.cve-looks,.cve-ctrl,.cve-stage{grid-column:1;grid-row:auto}}
.cve-ctrl,.cve-looks{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px;color:var(--body)}
.cve-ctrl{display:flex;flex-direction:column;gap:18px}
.cve-label{font-size:13.5px;font-weight:600;color:var(--ink);margin:0 0 8px}
.cve button{font-family:inherit;cursor:pointer}
.cve-presets{display:flex;flex-direction:column;gap:5px}
.cve-presets button{text-align:left;padding:9px 12px;border-radius:9px;border:1px solid var(--line);background:transparent;font-weight:600;font-size:13.5px;line-height:1.3;color:var(--ink)}
.cve-presets small,.lk small{display:block;font-weight:400;font-size:12px;line-height:1.35;color:var(--muted);margin-top:2px}
.cve-presets button:hover,.lk:hover,.cve-seg button:hover{border-color:var(--line-2)}
.cve-presets button[aria-pressed="true"],.lk[aria-pressed="true"],.cve-seg button[aria-pressed="true"]{border-color:#8b7bf0;background:rgba(139,123,240,.16);box-shadow:0 0 0 1px #8b7bf0}
.cve-seg{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
.cve-seg.four{grid-template-columns:1fr 1fr}
.cve-seg button{padding:8px 0;border-radius:8px;border:1px solid var(--line);background:transparent;font-weight:600;font-size:13px;color:var(--ink)}
.cve-seg button:disabled{opacity:.4;cursor:not-allowed}
.cve-ctrl select{width:100%;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:var(--panel-2);font-size:13.5px;color:var(--ink)}
.cve-chips{display:flex;flex-wrap:wrap;gap:5px}
.cve-chips button{padding:5px 10px;border-radius:999px;border:1px solid var(--line);background:transparent;font-size:12px;color:var(--faint);text-decoration:line-through}
.cve-chips button[aria-pressed="true"]{color:var(--ink);text-decoration:none;border-color:var(--line-2);background:var(--panel-2)}
.cve-row{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-top:10px}
.cve-swatches{display:inline-flex;gap:8px}
.cve-swatches button{width:26px;height:26px;border-radius:50%;border:2px solid transparent;padding:0}
.cve-swatches button[aria-pressed="true"]{border-color:var(--ink);box-shadow:0 0 0 2px var(--panel)}
.cve-swatches button:disabled{opacity:.3;cursor:not-allowed}
.cve-check{font-size:13px;color:var(--body);display:inline-flex;gap:6px;align-items:center;cursor:pointer}
.cve-check:has(:disabled){opacity:.45;cursor:not-allowed}
.cve-check input{accent-color:#8b7bf0}
.cve-fit{font-size:12.5px;line-height:1.7;color:var(--body);background:var(--panel-2);border-radius:9px;padding:10px 12px}
.cve-fit b{color:var(--ink)}
.cve-actions{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.cve-actions button,.cve-evolve{padding:10px 12px;border-radius:8px;border:1px solid #8b7bf0;background:#6d5cf0;color:#fff;font-weight:600;font-size:13px}
.cve-actions button:hover,.cve-evolve:hover{background:#5d4be0}
.cve-actions button.alt{background:transparent;color:var(--ink);border-color:var(--line-2)}
.cve-note{font-size:12.5px;color:var(--muted);line-height:1.55;margin:10px 0 0}
.cve-note a{color:var(--ink);font-weight:600}
.cve button:focus-visible,.cve select:focus-visible{outline:2px solid #8b7bf0;outline-offset:2px}

/* the look picker */
.lk-row{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.lk{display:flex;flex-direction:column;justify-content:flex-start;text-align:left;padding:7px 7px 9px;border-radius:10px;border:1px solid var(--line);background:transparent;font-weight:600;font-size:13px;color:var(--ink);min-width:0}
.lk-evo{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:16px 0 0}
.lk-evo p{margin:0;font-size:12.5px;line-height:1.5;color:var(--muted);flex:1;min-width:230px;max-width:70ch}
.lk-evo+.lk-row{margin-top:12px}
.lk-new{animation:lk-in .5s cubic-bezier(.16,1,.3,1) backwards;animation-delay:calc(var(--i)*45ms)}
@keyframes lk-in{from{opacity:0;transform:translateY(10px) scale(.96)}}
@media(prefers-reduced-motion:reduce){.lk-new{animation:none}}
@media(max-width:1180px){.lk-row{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:420px){.lk-row{grid-template-columns:repeat(2,minmax(0,1fr))}}
.lt{box-sizing:border-box;align-self:stretch;border:1px solid var(--line);display:flex;flex-direction:column;height:112px;border-radius:5px;background:#fff;margin-bottom:8px;overflow:hidden;gap:5px}
.lt i{display:block}
.lt-head{position:relative;display:block;overflow:hidden;flex-shrink:0}
.lt-head .cve-art{position:absolute;inset:0;width:100%;height:100%}
.lt-head i{position:absolute;left:8px;height:4px;width:44%;border-radius:2px;background:#fff;bottom:14px}
.lt-head i+i{bottom:7px;height:2.5px;width:30%;background:var(--hi)}
.lt-lines{display:grid;grid-template-columns:1fr 1fr;gap:5px 7px;padding:0 8px}
.lt-lines i{height:2.5px;border-radius:2px;background:#cbd2dd}
.lt-signature .lt-head{height:36px;margin:6px 6px 0;border-radius:4px;background:linear-gradient(110deg,var(--a),var(--b))}
.lt-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:2.5px;padding:0 6px}.lt-tiles i{height:9px;border-radius:2px}
.lt-latent .lt-head{height:72px;background:color-mix(in srgb,var(--a) 42%,#05060f)}
.lt-latent .lt-lines{grid-template-columns:22px 1fr}
.lt-lineage .lt-head{height:62px;padding-top:0}.lt-lineage .lt-head .cve-art{inset:16px 0 0;height:46px}
.lt-lineage .lt-head i{bottom:auto;top:7px;background:var(--a)}.lt-lineage .lt-head i+i{top:14px;background:var(--b)}
.lt-lineage .lt-lines{grid-template-columns:1fr;margin-left:14px;border-left:1.5px solid var(--b)}
.lt-editorial .lt-head{height:70px;background:var(--a)}.lt-editorial .lt-head .cve-art{left:auto;width:50%}
.lt-editorial .lt-head i{width:36%;height:7px;bottom:22px}.lt-editorial .lt-head i+i{width:26%;height:7px;bottom:11px}
.lt-classic,.lt-compact{padding-top:10px}
.lt-classic .lt-head,.lt-compact .lt-head{height:20px}.lt-classic .lt-head i{background:var(--a);bottom:10px}.lt-classic .lt-head i+i{background:#d8a72a;bottom:2px;width:calc(100% - 16px);height:2px}
.lt-compact .lt-head i{background:#111827;bottom:10px}.lt-compact .lt-head i+i{background:#111827;height:1px;width:calc(100% - 16px);bottom:2px}
.lt-classic .lt-lines,.lt-compact .lt-lines{grid-template-columns:1fr}.lt-compact .lt-lines{gap:3px}.lt-compact .lt-lines i{background:#8a93a1}

/* ================= the sheet: shared rules (points, because it is paper) ================= */
.cve-sheet{zoom:var(--zoom,1);background:#fff;color:#2b3442;border-radius:4px;box-shadow:0 18px 50px rgba(0,0,0,.35);font-size:9pt;line-height:1.42;overflow:hidden;container-type:inline-size;padding:12mm 0}
.cve-sheet.bleed{padding-top:0}
.cve-measure{position:absolute;left:-9999px;top:0;width:210mm;visibility:hidden;zoom:1;box-shadow:none}
.s-in{--m:12mm;font-variant-numeric:lining-nums tabular-nums}
.s-in *{box-sizing:border-box}
.s-in h2,.s-in h3,.s-in p,.s-in ul,.s-in figure{margin:0;padding:0}
.s-in ul{list-style:none}
.s-in b{font-weight:700}
.s-in h2{font-size:22pt;font-weight:800;letter-spacing:-.02em;line-height:1.08;color:var(--ink);text-wrap:balance}
.cve-head{position:relative;margin:0 var(--m);display:flex;gap:16px;align-items:center}
.cve-id{position:relative;min-width:0}
.cve-head .cve-art{position:absolute;inset:0;width:100%;height:100%}
.cve-photo{position:relative;width:64px;height:64px;border-radius:50%;object-fit:cover;flex-shrink:0;background:#fff}
.cve-job{font-size:10.5pt;font-weight:500;line-height:1.3}
.cve-aff{font-size:8pt}
.s-in .cve-job{margin-top:3px}.s-in .cve-aff{margin-top:3px}
.s-in .cve-chipset{margin-top:8px;display:flex;flex-wrap:wrap;gap:4px 12px;font-size:7.5pt}
.cve-stats{margin:10px var(--m) 0;display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.cve-stats b{display:block;font-weight:800;line-height:1.05}
.cve-stats span{display:block;line-height:1.25}
.s-in .cve-lead{margin:13px var(--m) 0;max-width:none;text-wrap:pretty}
.cve-body{margin:0 var(--m)}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:0 22px}
.s-in section{min-width:0;margin-top:15px}
.s-in h3{display:flex;align-items:center;gap:8px;break-after:avoid;color:var(--ink);font-size:12pt;font-weight:800;letter-spacing:-.01em;line-height:1.2;margin-bottom:7px}
.s-in h3 i{font-style:normal}
.s-in ul{display:grid;gap:6px 20px;align-items:start}
.s-in .wide ul{grid-template-columns:1fr 1fr}
.s-in li{display:grid;grid-template-columns:62px minmax(0,1fr);gap:8px;break-inside:avoid;font-size:8.2pt;line-height:1.36}
.s-in li.bul{display:block;position:relative;padding-left:11px}
.s-in li.bul::before{content:"";position:absolute;left:0;top:.48em;width:5px;height:5px;border-radius:50%;background:var(--b)}
.when{font-size:7.5pt;font-weight:700;color:var(--ink);line-height:1.4;padding-top:.5px}
.tx b{color:#1b2330;line-height:1.3}
.tx small{display:block;font-size:7.5pt;color:#59626f;line-height:1.36;margin-top:1px}
.badge{display:inline-block;font-style:normal;color:#fff;font-size:6.6pt;font-weight:700;letter-spacing:.03em;border-radius:3px;padding:.5px 5px;margin-right:5px;vertical-align:.5px;white-space:nowrap}
.bar{display:block;height:5px;border-radius:4px;background:var(--line);overflow:hidden;margin-top:4px}
.bar i{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,var(--a),var(--b))}
.amt{display:block;font-weight:800;font-size:8.2pt;color:var(--b);margin-top:2px}
.tags{display:flex;flex-wrap:wrap;gap:4px}
.tags span{background:var(--wash);border:1px solid var(--line);border-radius:20px;padding:1px 8px;font-size:7.5pt;color:#2b3442}
.s-in li.tagrow{grid-template-columns:86px 1fr}
.cards ul{grid-template-columns:repeat(var(--n),1fr)!important;align-items:stretch;gap:9px}
.s-in .cards li{display:block;padding:10px 12px;border-radius:9px}
.s-in .cards li::before{display:none}
.cards .when{display:block;font-size:7.5pt}
.cards .tx b{display:block;font-size:9.6pt;margin-bottom:3px}
.cards .tx small{font-size:7.8pt;line-height:1.42}
.s-in .cve-foot{margin:16px var(--m) 0;font-size:7.2pt;color:#5b6472;line-height:1.4}
.cve-charts{margin:14px var(--m) 0;display:grid;grid-template-columns:1fr 1fr;gap:22px;break-inside:avoid}
.cve-chart2{display:grid;gap:9px;align-content:space-between}
.cve-charts figcaption{font-size:8pt;font-weight:700;color:var(--ink);margin-bottom:6px}
.cve-charts svg{display:block;width:100%;height:auto;overflow:visible}
.cve-charts svg text{font-size:8px;fill:#3b4452;font-family:inherit}.cve-charts svg .ax{fill:#5b6472}
.s-in .cve-legend{display:flex;gap:12px;font-size:7.4pt;color:#3b4452;margin-top:4px}
.cve-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}
.cve-hbars{display:grid;gap:4px}
.cve-hbars div{display:grid;grid-template-columns:96px 1fr 46px;gap:8px;align-items:center;font-size:7.5pt;line-height:1.25}
.cve-hbars .track{height:7px}.cve-hbars .track i{display:block;height:100%;border-radius:0 4px 4px 0;background:var(--b)}
.cve-hbars b{text-align:right}

/* ----- Signature: after the designed Industry PDF ----- */
.t-signature .cve-head{border-radius:14px;padding:16px 20px;background:linear-gradient(120deg,var(--a),var(--b));color:#fff;overflow:hidden}
.t-signature .cve-head .cve-art{opacity:.5}
.t-signature .has-art::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,var(--a) 34%,color-mix(in srgb,var(--a) 72%,transparent) 62%,transparent 96%)}
.t-signature .cve-photo,.t-signature .cve-id{z-index:1}
.t-signature h2{color:#fff}.t-signature h2 span{color:var(--hi)}
.t-signature .cve-photo{border:2px solid rgba(255,255,255,.6)}
.t-signature .cve-chipset{gap:5px}
.t-signature .cve-chipset span{background:color-mix(in srgb,var(--a) 72%,#fff 14%);border-radius:20px;padding:2px 9px;white-space:nowrap}
.t-signature .cve-chipset b{color:var(--hi)}
.t-signature .cve-stats div{border-radius:9px;padding:8px 11px;color:#fff;background:var(--tile)}
.t-signature .cve-stats b{font-size:16pt}.t-signature .cve-stats span{font-size:7.5pt;font-weight:600;margin-top:3px}
.t-signature h3{padding-bottom:5px;background:linear-gradient(90deg,#d8a72a 30%,#e5e7eb 30%) left bottom/100% 2px no-repeat}
.t-signature h3 i{background:var(--ink);color:#fff;font-size:8pt;font-weight:700;border-radius:5px;padding:2px 7px}
.t-signature .cards li{color:#fff}
.t-signature .cards li{background:linear-gradient(150deg,var(--c),color-mix(in srgb,var(--c) 72%,#000))}
.t-signature .cards li:nth-child(3n+1){--c:var(--c1)}.t-signature .cards li:nth-child(3n+2){--c:var(--c2)}.t-signature .cards li:nth-child(3n){--c:var(--c3)}
.t-signature .cards :is(b,small,.when){color:#fff}
.t-signature li.bul::before{background:#d8a72a}
.t-signature .sec-ip li{background:#fbf7ec;border:1px solid #ecdcae;border-radius:5px;padding:5px 9px}

/* ----- Latent: a dark cover with the artwork at full size, then headings in the margin ----- */
.t-latent .cve-head{margin:0;min-height:98mm;padding:14mm var(--m) 8mm;background:var(--deep);color:#fff;align-items:flex-end;overflow:hidden}
.t-latent .has-art::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,var(--deep) 24%,color-mix(in srgb,var(--deep) 70%,transparent) 44%,transparent 60%)}
.t-latent .cve-photo,.t-latent .cve-id{z-index:1}
.t-latent .cve-photo{width:92px;height:112px;border-radius:6px}
.t-latent h2{font-family:'Space Grotesk','Inter',sans-serif;font-weight:700;font-size:29pt;letter-spacing:-.035em;color:#fff;line-height:1}
.t-latent h2 span{color:var(--hi)}
.t-latent .cve-job{color:var(--hi);margin-top:7px}
.t-latent .cve-chipset b{font-weight:500;opacity:.8}
.t-latent .cve-stats{margin:0;padding:11px var(--m);background:var(--b);color:#fff;gap:16px}
.t-latent .cve-stats div{display:flex;align-items:baseline;gap:7px}
.t-latent .cve-stats b{font-family:'Space Grotesk','Inter',sans-serif;font-size:15pt;font-weight:700;letter-spacing:-.02em;white-space:nowrap}.t-latent .cve-stats span{font-size:7.8pt}
.t-latent .cve-lead{font-size:10.4pt;line-height:1.45;color:var(--ink);margin-left:calc(var(--m) + 43mm)}
.t-latent .cve-charts{margin-left:calc(var(--m) + 43mm)}
.t-latent .cve-hbars div{grid-template-columns:76px 1fr 40px;gap:6px}
.t-latent section{display:grid;grid-template-columns:37mm minmax(0,1fr);gap:6mm;border-top:1px solid var(--line);padding-top:10px}
.t-latent h3{font-family:'Space Grotesk','Inter',sans-serif;font-weight:700;font-size:12pt;align-items:flex-start;color:var(--b)}
.t-latent .pair{display:block}
.t-latent .wide ul{grid-template-columns:1fr}
.t-latent :is(.sec-awards,.sec-service,.sec-membership,.sec-roles,.sec-development,.sec-ip).wide ul{grid-template-columns:1fr 1fr}
.t-latent .badge{background:none!important;color:var(--b);border:1px solid var(--b);padding:0 5px;font-weight:600}
.t-latent .cards ul{grid-template-columns:1fr!important;gap:7px}
.t-latent .cards li{padding:0;border-radius:0;display:grid;grid-template-columns:62px 1fr}
.t-latent .cards li.bul{display:block}
.t-latent .cards .tx b{font-size:9pt;margin-bottom:0}

/* ----- Lineage: white paper; the tree is the masthead and its trunk runs down the page ----- */
.t-lineage .cve-head{display:grid;grid-template-columns:auto 1fr;padding-bottom:0}
.t-lineage .cve-head.has-art{padding-bottom:50mm}
.t-lineage .cve-head .cve-art{inset:auto calc(var(--m)*-1) 0;width:calc(100% + 2*var(--m));height:49mm}
.t-lineage h2{font-family:'Space Grotesk','Inter',sans-serif;font-weight:700;font-size:25pt;letter-spacing:-.03em}
.t-lineage h2 span{color:var(--b)}
.t-lineage .cve-job{color:var(--b)}
.t-lineage .cve-aff,.t-lineage .cve-chipset{color:#4b5563}
.t-lineage .cve-stats{border-block:1.5px solid var(--ink);padding:8px 0}
.t-lineage .cve-stats b{font-family:'Space Grotesk','Inter',sans-serif;font-size:15pt;color:var(--ink);font-weight:700}.t-lineage .cve-stats span{font-size:7.8pt;color:#4b5563}
.t-lineage .cve-body{position:relative;margin-top:14px}
.t-lineage .cve-body section{margin-top:0;padding:0 0 15px 84px;position:relative}
.t-lineage .cve-body section::before{content:"";position:absolute;left:69px;top:0;bottom:0;width:2px;background:var(--b)}
.t-lineage .pair{display:block}
.t-lineage h3{position:relative;font-family:'Space Grotesk','Inter',sans-serif;font-weight:700;font-size:13pt;letter-spacing:-.02em;margin-left:5px}
.t-lineage h3::before{content:"";position:absolute;left:-25.5px;top:1px;width:13px;height:13px;border-radius:50%;background:#fff;border:3.5px solid var(--b)}
.t-lineage li,.t-lineage li.bul{display:block;position:relative;padding-left:5px}
.t-lineage li::before,.t-lineage li.bul::before{content:"";position:absolute;left:-14px;top:-1px;width:13px;height:8px;border:solid var(--b);border-width:0 0 1.2px 1.2px;border-radius:0 0 0 8px;background:none}
.t-lineage li .when{position:absolute;left:-84px;width:62px;text-align:right;line-height:1.25}
.t-lineage .wide ul{grid-template-columns:1fr}
.t-lineage :is(.sec-awards,.sec-service,.sec-membership,.sec-roles,.sec-ip).wide ul{grid-template-columns:1fr 1fr}
.t-lineage .wide:is(.sec-awards,.sec-service,.sec-membership,.sec-roles) li:nth-child(even)::before{border-width:0 0 1.2px;border-radius:0;top:-2px;width:10px;left:-9px}
.t-lineage .cards ul{grid-template-columns:1fr!important;gap:6px}
.t-lineage .cards li{padding:0 0 0 5px;border-radius:0}.t-lineage .cards li::before{display:block}
.t-lineage .cards .tx b{font-size:9pt;margin-bottom:0}
.t-lineage li.tagrow .when{line-height:1.5}

/* ----- Editorial: a cover split between a serif name and the tiles, newspaper columns below ----- */
.t-editorial .cve-head{margin:0;min-height:98mm;padding:12mm var(--m) 10mm;background:var(--a);color:#fff;flex-direction:column;align-items:flex-start;justify-content:space-between;overflow:hidden}
.t-editorial .has-art .cve-id{width:98mm}
.t-editorial .cve-head .cve-art{inset:0 0 0 auto;width:92mm;height:100%}
.t-editorial .cve-photo{width:72px;height:72px}
.t-editorial .cve-id{margin-top:auto}
.t-editorial h2{font-family:'Young Serif',Georgia,serif;font-weight:400;font-size:28pt;letter-spacing:-.02em;color:#fff;line-height:1.02}
.t-editorial h2 span{color:var(--hi)}
.t-editorial .cve-job{margin-top:8px}
.t-editorial .cve-chipset{gap:2px 10px}.t-editorial .cve-chipset b{color:var(--hi);font-weight:600}
.t-editorial .cve-stats{margin-top:14px;gap:0}
.t-editorial .cve-stats div{padding-left:12px;border-left:1px solid var(--line)}.t-editorial .cve-stats div:first-child{padding-left:0;border:0}
.t-editorial .cve-stats b{font-family:'Young Serif',Georgia,serif;font-weight:400;font-size:20pt;color:var(--b)}.t-editorial .cve-stats span{font-size:7.8pt;color:#4b5563;margin-top:2px}
.t-editorial .cve-lead{font-family:'Young Serif',Georgia,serif;font-size:11pt;line-height:1.42;color:var(--ink)}
.t-editorial section{border-top:2.5px solid var(--ink);padding-top:6px}
.t-editorial h3{font-family:'Young Serif',Georgia,serif;font-weight:400;font-size:15pt;letter-spacing:-.01em}
.t-editorial .cve-charts{border-top:2.5px solid var(--ink);padding-top:9px}
.t-editorial .when{color:var(--b)}
.t-editorial .wide ul{column-rule:1px solid var(--line)}
.t-editorial .cards li{padding:0 12px 0 0;border-radius:0}
.t-editorial .cards .tx b{font-family:'Young Serif',Georgia,serif;font-weight:400;font-size:11.5pt;color:var(--ink)}
.t-editorial .badge{border-radius:0}

/* ----- Classic and Compact: plain lists ----- */
.t-classic .cve-head{padding-bottom:0}
.t-classic h2{color:var(--a)}.t-classic .cve-photo{border:2px solid var(--a)}
.t-classic :is(.cve-job,.cve-aff,.cve-chipset),.t-compact :is(.cve-job,.cve-aff,.cve-chipset){color:#4b5563;font-size:8.6pt;font-weight:400}
.t-classic .cve-chipset b,.t-compact .cve-chipset b{font-weight:600}
.t-classic .cve-stats div{border-radius:7px;padding:6px 10px;background:var(--a);color:#fff}
.t-classic .cve-stats b{font-size:12pt}.t-classic .cve-stats span{font-size:7.5pt}
.t-classic .cve-lead{border-bottom:2.5px solid #d8a72a;padding-bottom:10px}
.t-classic h3,.t-compact h3{font-size:9.4pt;letter-spacing:.01em;color:var(--a);border-bottom:1px solid #d5dae2;padding-bottom:3px;margin-bottom:5px}
.t-classic section{margin-top:12px}
.t-classic ul{gap:3px}.t-classic li{font-size:8.8pt;grid-template-columns:78px 1fr}
.t-classic li>.when{color:var(--a)}
.t-compact h2{font-size:16pt;letter-spacing:0;font-weight:700}
.t-compact .cve-chipset{margin-top:2px}
.t-compact .cve-stats{display:flex;flex-wrap:wrap;gap:0 18px;margin-top:6px}
.t-compact .cve-stats div{display:flex;gap:5px;align-items:baseline;font-size:8pt}
.t-compact .cve-lead{border-bottom:1px solid #111827;margin-top:6px;padding-bottom:6px;font-size:8.4pt}
.t-compact section{margin-top:9px}.t-compact h3{font-size:8.8pt;border-color:#6d7687;margin-bottom:3px}
.t-compact ul{gap:1.5px}.t-compact li{font-size:8.2pt;line-height:1.3;grid-template-columns:70px 1fr;color:#111827}
.t-compact .when{font-weight:600}
.t-compact .cve-foot{margin-top:9px}

/* ================= narrow column: phones ================= */
@container (max-width:640px){
  .s-in{--m:18px;font-size:11pt}
  .s-in li,.s-in .cards .tx small,.t-latent .cve-lead,.t-editorial .cve-lead{font-size:10.5pt}
  .s-in .cards .tx b{font-size:11.5pt}
  .tx small,.when,.cve-aff,.s-in .cve-chipset,.tags span,.amt,.cve-charts figcaption,.cve-hbars div,.s-in .cve-legend,.cve-stats span,.s-in .cve-foot{font-size:9pt!important}
  .badge{font-size:7.8pt}
  .s-in h2{font-size:21pt!important}
  .cve-head,.t-lineage .cve-head{display:flex;flex-direction:column;align-items:flex-start;gap:12px}
  .t-signature .cve-chipset span{white-space:normal;overflow-wrap:anywhere}
  .t-signature .has-art::after{background:linear-gradient(180deg,color-mix(in srgb,var(--a) 82%,transparent),var(--a) 70%)}
  .cve-stats{grid-template-columns:1fr 1fr!important;gap:8px}
  .t-latent .cve-stats div{display:block}
  .pair,.s-in .wide ul,.cards ul,.cve-charts{grid-template-columns:minmax(0,1fr)!important}
  .t-latent section{display:block}
  .t-latent .cve-lead,.t-latent .cve-charts{margin-left:var(--m)}
  .t-latent .cve-head{min-height:380px;justify-content:flex-end}
  .t-latent .cve-photo{width:76px;height:92px}
  .t-editorial .cve-head{height:auto;padding:22px var(--m)}
  .t-editorial .cve-head.has-art{padding-top:224px}
  .t-editorial .has-art .cve-id{width:auto}
  .t-editorial .cve-head .cve-art{inset:0 0 auto;width:100%;height:200px}
  .t-editorial .cve-stats div{padding-left:0;border:0}
  .t-lineage .cve-head.has-art{padding-bottom:150px}
  .t-lineage .cve-head .cve-art{height:140px}
  .t-lineage .cve-body section{padding-left:24px}
  .t-lineage .cve-body section::before{left:9px}
  .t-lineage li .when{position:static;display:block;width:auto;text-align:left}
  .t-lineage .wide li:nth-child(even)::before{border-width:0 0 1.2px 1.2px!important;border-radius:0 0 0 8px!important;left:-14px!important;width:13px!important;top:-1px!important}
  .s-in li.tagrow{display:block}
}

@media print{
  header:not(.cve-head),footer,.dark-band,.cve-ctrl,.cve-looks,.cve-measure,.cve-intro,#akmal-assistant,.pt-root{display:none!important}
  html,body,main,.cve-page{background:#fff!important;background-image:none!important;padding:0!important;margin:0!important;min-height:0!important}
  html,html[data-theme]{color-scheme:light!important}   /* otherwise the dark theme paints the page margins black */
  .cve{display:block;max-width:none;margin:0}
  .cve-sheet{zoom:1;width:210mm;padding:0!important;box-shadow:none!important;border-radius:0;overflow:visible;transform:none!important;background-image:none!important}
  .cve-sheet *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;
