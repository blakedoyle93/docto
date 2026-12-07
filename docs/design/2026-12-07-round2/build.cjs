// Assembles the round-2 mocks. Page content lives once in parts/body.html so every direction shows
// the same records; each direction is parts/base.css (mechanics) + parts/<id>.css (tokens and look).
// Output files are self-contained (logo inlined, CSS inlined; only the Google Fonts link is remote).
// Run: node docs/design/2026-12-07-round2/build.cjs
const fs = require("fs");
const path = require("path");
const here = __dirname;
const read = (p) => fs.readFileSync(path.join(here, p), "utf8");
const G = "https://fonts.googleapis.com/css2?";
const dirs = [
  { id: "d1", file: "d1-print-proof", name: "D1 Print proof", fonts: "family=Newsreader:ital,opsz,wght@0,6..72,300..700;1,6..72,300..700",
    note: "Mock notes. One face (Newsreader). Record type is a run-in italic word, not a label row. Sources sit in the margin at wide widths and fold under the text on a phone. Pink appears only where something is decided or proposed. The second claim shows the handle at hover; the third shows it pressed." },
  { id: "d2", file: "d2-lamp", name: "D2 Lamp", fonts: "family=Bitter:ital,wght@0,400..700;1,400..700&family=Barlow+Semi+Condensed:wght@400;500;600",
    note: "Mock notes. Dark first. Record type is a shape plus a word in the rail: circle claim, ring evidence, diamond decision, triangle draft, square visual. Evidence is inset; options and the decision sit on a raised surface. The second claim shows the handle at hover; the third shows it pressed." },
  { id: "d3", file: "d3-report", name: "D3 Report", fonts: "family=Libre+Franklin:wght@400..800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400..700;1,8..60,400..700",
    note: "Mock notes. Navy masthead, section headings on a band, reading column on the left and a working column (type, evidence, links, handle) on the right that folds under the text on a phone. The second claim shows the handle at hover; the third shows it pressed." },
  { id: "d4", file: "d4-pico-swiss", name: "D4 Pico Swiss", fonts: "family=Archivo:ital,wdth,wght@0,62..125,100..900;1,62..125,100..900",
    note: "Mock notes. One face (Archivo) on its width axis: wide and heavy for headings, narrow for labels. Record type is carried by rule weight and ground. Colour is flat blocks only. The second claim shows the handle at hover; the third shows it pressed." },
  { id: "d5", file: "d5-marked-up", name: "D5 Marked-up printout", fonts: "family=Spectral:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Instrument+Sans:wdth,wght@75..100,400..700",
    note: "Mock notes. Three marker forms, each tied to record data: a highlight band means decided or proposed, a thick underline means draft or in conflict, a bracket means a visual. Claims and evidence carry no mark. The second claim shows the handle at hover; the third shows it pressed." },
  { id: "d6", file: "d6-hybrid", name: "D6 Hybrid", fonts: "family=Newsreader:ital,opsz,wght@0,6..72,300..700;1,6..72,300..700",
    note: "Mock notes. D1's single face, rules and margin notes, with two of D5's marker forms. A pink band means decided or proposed. An amber underline or hatch means draft, in conflict or flagged. Nothing else is coloured. The second claim shows the handle at hover; the third shows it pressed." },
];
const logo = read("../../logo/doctopus.svg").replace(/<style>.*?<\/style>/s, "").replace(/ width="128" height="128"/, ' aria-hidden="true"');
const dots = '<svg viewBox="0 0 20 4" width="20" height="4" aria-hidden="true"><circle cx="2" cy="2" r="2"/><circle cx="10" cy="2" r="2"/><circle cx="18" cy="2" r="2"/></svg>';
const more = `<button class="rmore" aria-label="Record actions" aria-haspopup="menu">${dots}</button>`;
const moreOpen = `<button class="rmore" aria-label="Record actions" aria-haspopup="menu" aria-expanded="true" aria-controls="demo-menu">${dots}</button>`;
const script = `(function(){var r=document.documentElement,b=document.getElementById('theme');
function cur(){return r.dataset.theme==='auto'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):r.dataset.theme}
function lab(){b.textContent=cur()==='dark'?'Light':'Dark'}lab();
b.onclick=function(){r.dataset.theme=cur()==='dark'?'light':'dark';lab()};
var m=document.getElementById('demo-menu'),h=document.querySelector('[aria-controls="demo-menu"]');
h.onclick=function(){m.hidden=!m.hidden;h.setAttribute('aria-expanded',String(!m.hidden))};
document.getElementById('lens').onclick=function(){};})();`;
const only = process.argv.slice(2);
for (const d of dirs) {
  if (only.length && !only.includes(d.id)) continue;
  if (!fs.existsSync(path.join(here, `parts/${d.id}.css`))) continue;
  let css = read(`parts/${d.id}.css`);
  const ext = css.match(/\/\*extends (d\d)\*\//);
  if (ext) css = css + "\n" + read(`parts/${ext[1]}.css`).replace(/\/\*(light|dark)\*\/.*\n/g, "") + css.split("/*overrides*/")[1], css = css.replace(/\/\*overrides\*\/[\s\S]*?(?=\n:root\{--serif)/, "");
  const light = (css.match(/\/\*light\*\/(.*)/) || [])[1], dark = (css.match(/\/\*dark\*\/(.*)/) || [])[1];
  if (!light || !dark) throw new Error(d.id + ": missing token lines");
  const look = css.replace(/\/\*(light|dark)\*\/.*\n/g, "");
  const tokens = `:root,[data-theme="light"]{color-scheme:light;${light.trim()}}\n@media (prefers-color-scheme:dark){:root[data-theme="auto"]{color-scheme:dark;${dark.trim()}}}\n[data-theme="dark"]{color-scheme:dark;${dark.trim()}}`;
  const body = read("parts/body.html").replace("{{LOGO}}", logo).replace(/{{MORE}}/g, more).replace("{{MORE_OPEN}}", moreOpen).replace("{{NOTE}}", d.note);
  const html = `<!doctype html>
<html lang="en" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${d.name} (mock)</title>
<!-- MOCK ONLY. Generated by build.cjs from parts/body.html + parts/base.css + parts/${d.id}.css. Fonts load from Google Fonts for preview. -->
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${G}${d.fonts}&display=swap">
<style>
${tokens}
${read("parts/base.css")}
/* ---- ${d.name} ---- */
${look}</style>
</head>
<body>
${body}<script>
${script}
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(here, d.file + ".html"), html);
  console.log("wrote", d.file + ".html", (html.length / 1024).toFixed(0) + "KB");
}
