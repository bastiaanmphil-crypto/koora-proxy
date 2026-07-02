// ============================================================
//  Koora Qzz — beIN Max 1 (966) proxy server
//  خاص يخدم على VPS بـ IP ثابت (مثلاً Oracle Cloud مجاني).
//  دابا جميع الطلبات كتخرج من IP واحد → الـ token كيتطابق → يخدم مزيان.
//  تشغيل:  node server.js   (خاص Node 18+)
// ============================================================
const http = require("http");

const SOURCE = "https://dlhd.st";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const REFS = ["https://hamis.romponalis.st/", "https://dlhd.st/", ""];
const PORT = process.env.PORT || 8080;

function h(ref){ return { "User-Agent": UA, "Referer": ref + "/", "Origin": ref }; }
function hdrs(ref){ const o = { "User-Agent": UA }; if (ref){ o["Referer"]=ref; o["Origin"]=ref.slice(0,-1); } return o; }
function b64(s){ return Buffer.from(s, "base64").toString("utf8"); }
function absUrl(u, base, pq){ let f = u.startsWith("http") ? u : base + u; if (pq && !f.includes("?")) f += "?" + pq; return f; }

function rewrite(text, base, origin, pq){
  return text.split("\n").map(line=>{
    line = line.trim();
    if (!line) return line;
    if (line.startsWith("#")) return line.replace(/URI="([^"]+)"/g, (m,u)=>`URI="${origin}/seg?u=${encodeURIComponent(absUrl(u,base,pq))}"`);
    return `${origin}/seg?u=${encodeURIComponent(absUrl(line,base,pq))}`;
  }).join("\n");
}

async function resolve(){
  const page = await (await fetch(`${SOURCE}/stream/stream-966.php`, { headers: h(SOURCE) })).text();
  const iframe = (page.match(/<iframe[^>]*src=["']([^"']+)["']/i) || [])[1];
  if (!iframe) return null;
  const body = await (await fetch(iframe, { headers: h(SOURCE) })).text();
  const m = (body.match(/atob\(\s*['"]([^'"]+)['"]\s*\)/) || [])[1];
  return m ? b64(m) : null;
}

async function fetchMedia(u){
  let last;
  for (const ref of REFS){
    last = await fetch(u, { headers: hdrs(ref) });
    if (last.ok) return last;
  }
  return last;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };

  try {
    if (path === "/seg") {
      const target = url.searchParams.get("u");
      if (!target) { res.writeHead(400, cors); return res.end("missing u"); }
      const dec = decodeURIComponent(target);
      const r = await fetchMedia(dec);
      if (!r.ok) { res.writeHead(r.status, cors); return res.end("SEG " + r.status); }
      const buf = Buffer.from(await r.arrayBuffer());
      const head = buf.slice(0, 20).toString("utf8");
      if (/#EXTM3U/.test(head) || /\.m3u8(\?|$)/i.test(dec)) {
        const base = dec.replace(/[^/]*(\?.*)?$/, "");
        const pq = dec.split("?")[1] || "";
        res.writeHead(200, { ...cors, "Content-Type": "application/vnd.apple.mpegurl" });
        return res.end(rewrite(buf.toString("utf8"), base, url.origin, pq));
      }
      res.writeHead(200, { ...cors, "Content-Type": r.headers.get("content-type") || "video/mp2t" });
      return res.end(buf);
    }

    if (path === "/966" || path === "/") {
      const master = await resolve();
      if (!master) { res.writeHead(502, cors); return res.end("no m3u8"); }
      const mr = await fetchMedia(master);
      if (!mr.ok) { res.writeHead(mr.status, cors); return res.end("master " + mr.status); }
      const mbody = await mr.text();
      const mbase = master.replace(/[^/]*(\?.*)?$/, "");
      const mpq = master.split("?")[1] || "";
      const subLine = (mbody.split("\n").find(l => l.trim() && !l.startsWith("#")) || "").trim();
      let outBody, outBase, outPq;
      if (!subLine) { outBody = mbody; outBase = mbase; outPq = mpq; }
      else {
        const subUrl = absUrl(subLine, mbase, mpq);
        const sr = await fetchMedia(subUrl);
        if (!sr.ok) { res.writeHead(sr.status, cors); return res.end("sub " + sr.status); }
        outBody = await sr.text();
        outBase = subUrl.replace(/[^/]*(\?.*)?$/, "");
        outPq = subUrl.split("?")[1] || "";
      }
      res.writeHead(200, { ...cors, "Content-Type": "application/vnd.apple.mpegurl" });
      return res.end(rewrite(outBody, outBase, url.origin, outPq));
    }

    res.writeHead(200, cors); res.end("OK - use /966");
  } catch (e) {
    res.writeHead(500, cors); res.end("error: " + e.message);
  }
});

server.listen(PORT, () => console.log("Koora proxy running on port " + PORT));
