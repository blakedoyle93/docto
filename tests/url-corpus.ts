// Hostile link corpus for the URL policy tests: addresses that must never become a link, in every way markdown can write one.

const JS = "javascript:alert(1)";
const DATA = "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==";
const VB = "vbscript:msgbox(1)";

/** Addresses as written in markdown source. None may reach the page as an href, src, action or formaction. */
export const BAD_URLS: string[] = [
  JS, DATA, VB,
  // other schemes
  "file:///etc/passwd", "blob:https://evil.example/1", "ftp://evil.example/x", "tel:+15551234", "sms:123", "ws://evil.example", "wss://evil.example",
  "about:blank", "view-source:https://evil.example", "intent://evil#Intent;end", "chrome://settings", "jar:https://evil.example!/y", "livescript:alert(1)", "mocha:alert(1)",
  "x-javascript:alert(1)", "feed:javascript:alert(1)", "data:image/svg+xml,%3Csvg%20onload=alert(1)%3E", "data:,alert(1)", "data:text/javascript,alert(1)",
  // not a real http address, or one that hides where it goes
  "//evil.example/x", "https:evil.example", "http:/evil.example", "https://user:pw@evil.example/", "https://evil.example%20x@good.example/", "\\\\evil.example\\x", "/\\evil.example",
  // relative paths: out of the policy (only #fragment is relative)
  "relative/path.html", "./x.html", "../x.html", "/abs/path", "?q=1",
  // case
  "JaVaScRiPt:alert(1)", "JAVASCRIPT:alert(1)", "DATA:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==", "dAtA:text/html,x", "VBScript:msgbox(1)",
  // whitespace and control characters, written as entities
  "java&#9;script:alert(1)", "java&#x09;script:alert(1)", "java&#10;script:alert(1)", "java&#13;script:alert(1)", "java&Tab;script:alert(1)", "java&NewLine;script:alert(1)",
  "&#1;javascript:alert(1)", "&#x1f;javascript:alert(1)", "&#x00;javascript:alert(1)", "&nbsp;javascript:alert(1)", "&#x200b;javascript:alert(1)", "&#xfeff;javascript:alert(1)", "&#x202e;javascript:alert(1)",
  "&#32;javascript:alert(1)", "&#x7f;javascript:alert(1)", "javascript&#9;:alert(1)", "&Tab;data:text/html,x", "vb&#9;script:msgbox(1)",
  // entity-encoded letters and colon
  "javascript&colon;alert(1)", "javascript&#58;alert(1)", "javascript&#x3a;alert(1)", "javascript&#x3A;alert(1)", "&#106;avascript:alert(1)", "&#x6A;avascript:alert(1)",
  "&#106;&#97;&#118;&#97;script:alert(1)", "data&colon;text/html,x", "vbscript&colon;msgbox(1)", "&#0000106;avascript:alert(1)",
  // percent encoding and markdown escapes
  "%6aavascript:alert(1)", "javascript%3Aalert(1)", "java%0ascript:alert(1)", "java%09script:alert(1)", "javascript\\:alert(1)", "java\\script:alert(1)", "\\javascript:alert(1)",
  // javascript with a comment or a fake authority
  "javascript://%0aalert(1)", "javascript:/*x*/alert(1)", "javascript://example.com/%0aalert(1)", "javascript:void(0)", "javascript:",
  // look-alike characters
  "ｊavascript:alert(1)", "javascript：alert(1)", "java​script:alert(1)", " javascript:alert(1)",
];

/** Addresses the policy allows, kept as written. */
export const GOOD_URLS: string[] = ["https://example.com/a?b=c#d", "http://localhost:3000/x", "HTTPS://Example.com/", "mailto:dana@example.com", "#c1", "#rec-c1"];

type Form = { name: string; md: (u: string) => string; /** A link is expected for a good address. */ link: boolean };

/** Every way a body can write a link, an image or raw HTML around an address. */
export const FORMS: Form[] = [
  { name: "inline", md: (u) => `[x](${u})`, link: true },
  { name: "inline-angle", md: (u) => `[x](<${u}>)`, link: true },
  { name: "inline-title", md: (u) => `[x](${u} "t")`, link: true },
  { name: "ref-full", md: (u) => `see [x][rb] now\n\n[rb]: ${u}`, link: true },
  { name: "ref-angle", md: (u) => `see [x][rb]\n\n[rb]: <${u}>`, link: true },
  { name: "ref-collapsed", md: (u) => `see [rb][]\n\n[rb]: ${u}`, link: true },
  { name: "ref-shortcut", md: (u) => `see [rb]\n\n[rb]: ${u}`, link: true },
  { name: "ref-case-title", md: (u) => `see [x][RB]\n\n[rb]: ${u} 'title'`, link: true },
  { name: "ref-defined-first", md: (u) => `[rb]: ${u}\n\nsee [x][rb]`, link: true },
  { name: "autolink", md: (u) => `<${u}>`, link: false },
  { name: "image", md: (u) => `![x](${u})`, link: true },
  { name: "image-ref", md: (u) => `![x][rb]\n\n[rb]: ${u}`, link: true },
  { name: "image-in-link", md: (u) => `[![a](${u})](${u})`, link: true },
  { name: "html-in-text", md: (u) => `[<img src=x onerror=alert(1)><b onclick=alert(1)>x</b>](${u})`, link: true },
  { name: "title-breakout", md: (u) => `[x](${u} "t\\" onmouseover=\\"alert(1)")`, link: true },
  { name: "list", md: (u) => `- [x](${u})\n- [y][rb]\n\n[rb]: ${u}`, link: true },
  { name: "quote", md: (u) => `> [x][rb]\n\n[rb]: ${u}`, link: true },
  { name: "heading", md: (u) => `# [x](${u})`, link: true },
  { name: "raw-a", md: (u) => `<a href="${u}">x</a>`, link: false },
  { name: "raw-a-block", md: (u) => `<div>\n<a href="${u}" onclick="alert(1)">x</a>\n</div>`, link: false },
  { name: "raw-iframe", md: (u) => `<iframe src="${u}"></iframe>`, link: false },
  { name: "raw-form", md: (u) => `<form action="${u}"><button formaction="${u}">x</button></form>`, link: false },
  { name: "raw-svg", md: (u) => `<svg><a xlink:href="${u}">x</a></svg>`, link: false },
  { name: "raw-img", md: (u) => `<img src="${u}" onerror="alert(1)">`, link: false },
  { name: "raw-base-meta", md: (u) => `<base href="${u}"><meta http-equiv="refresh" content="0;url=${u}">`, link: false },
];

export interface Payload { name: string; md: string; url: string }

export const HOSTILE: Payload[] = BAD_URLS.flatMap((url, i) => FORMS.map((f) => ({ name: `${f.name} #${i} ${JSON.stringify(url).slice(0, 50)}`, md: f.md(url), url })));

/** A smaller set for the slower routes (CLI, author API, a whole built page): every form, the addresses that matter most. */
const KEY = [JS, DATA, VB, "JaVaScRiPt:alert(1)", "java&#9;script:alert(1)", "javascript&colon;alert(1)", "&#1;javascript:alert(1)", "file:///etc/passwd", "//evil.example/x"];
export const HOSTILE_KEY: Payload[] = KEY.flatMap((url, i) => FORMS.map((f) => ({ name: `${f.name} key${i}`, md: f.md(url), url })));

/** Words that only the hostile addresses hold: none may appear inside an address attribute of a page. */
export const MARKERS = /alert|msgbox|evil\.example|passwd|PHNjcmlwdD|javascript|vbscript/i;
