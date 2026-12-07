// Pulls the two "Rekap Keuangan" pages from Notion and writes src/data/finance.json.
// Env needed: NOTION_TOKEN (integration token). Page IDs are fixed to the known pages.
import { Client } from "@notionhq/client";
import { mkdir, writeFile } from "node:fs/promises";

const token = process.env.NOTION_TOKEN;
if (!token) {
  console.error("NOTION_TOKEN is not set. Create a Notion integration, share the pages with it, and export NOTION_TOKEN.");
  process.exit(1);
}

const PAGES = [
  { key: "des", id: "41f2fdbe-a2bc-8180-a19c-f620ca01dff8", label: "24 Nov – 24 Des 2026" },
  { key: "nov", id: "41b2fdbe-a2bc-812a-9340-ea2b43f03d52", label: "24 Okt – 24 Nov 2026" },
];

const notion = new Client({ auth: token });

const num = (t) => Number(String(t).replace(/[^\d]/g, "")) || 0;

function parseTables(md) {
  const tables = [];
  const re = /<table header-row="true">([\s\S]*?)<\/table>/g;
  let m;
  while ((m = re.exec(md))) {
    const rows = [...m[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) =>
      [...r[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) =>
        c[1].replace(/<[^>]+>/g, "").replace(/\*\*/g, "").trim()
      )
    );
    tables.push(rows);
  }
  return tables;
}

function parseDaily(md) {
  const days = [];
  const re = /<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g;
  let m;
  while ((m = re.exec(md))) {
    const head = m[1].replace(/<[^>]+>/g, "").trim();
    const [d, t] = head.split("·").map((s) => s.trim());
    const tables = parseTables(m[2]);
    const items = (tables[0] ?? []).slice(1).map((row) => {
      const [item, cat, src, val] = row;
      return { item, cat, src, val: num(val) };
    });
    days.push({ d, t: num(t), items });
  }
  return days;
}

function parsePeriod(md, label) {
  const tables = parseTables(md);
  const summary = tables.find((t) => t[0]?.[0] === "Pos") ?? [];
  const cats = tables.find((t) => t[0]?.[0] === "Kategori") ?? [];
  const cicilan = tables.find((t) => t[0]?.[0] === "Cicilan") ?? [];
  const tetap = tables.find((t) => t[0]?.[0] === "Biaya") ?? [];

  const gajiMatch = md.match(/Gaji:\*\* (Rp[\d.]+)/) ?? md.match(/Gaji:\* (Rp[\d.]+)/);
  const sisaMatch = md.match(/Sisa:\*\* (Rp[\d.]+)/) ?? md.match(/Sisa:\* (Rp[\d.]+)/);

  const pos = summary.slice(1).map((row) => {
    const [name, nominal] = row;
    const incl = name.match(/\((incl\.[^)]*)\)/);
    return {
      name: name.replace(/\s*\((incl\.[^)]*)\)/, ""),
      val: num(nominal),
      note: incl ? incl[1] : null,
    };
  });

  return {
    label,
    gaji: num(gajiMatch?.[1] ?? "0"),
    sisa: num(sisaMatch?.[1] ?? "0"),
    pos,
    kategori: cats.slice(1).map(([name, amt, pct]) => ({ name, val: num(amt), pct: Number(pct.replace("%", "").replace(",", ".")) || 0 })),
    daily: parseDaily(md).map(({ d, t, items }) => ({ d, t, items })),
    cicilan: cicilan.slice(1).map(([n, s, v, di]) => ({ name: n, src: s, val: num(v), di })),
    tetap: tetap.slice(1).filter((r) => r[0] !== "Total").map(([n, k, v, note]) => ({ name: n, kat: k, val: num(v), note })),
  };
}

const out = {};
for (const p of PAGES) {
  const blocks = await notion.blocks.children.list({ block_id: p.id, page_size: 200 });
  let md = "";
  for (const b of blocks.results) {
    if (b.type === "paragraph" && b.paragraph.rich_text.length) md += b.paragraph.rich_text.map((t) => t.plain_text).join("") + "\n\n";
    if (b.type === "heading_2") md += "## " + b.heading_2.rich_text.map((t) => t.plain_text).join("") + "\n\n";
    if (b.type === "quote") md += "> " + b.quote.rich_text.map((t) => t.plain_text).join("") + "\n\n";
    if (b.type === "table") {
      const rows = [];
      const tbl = await notion.blocks.children.list({ block_id: b.id, page_size: 200 });
      for (const row of tbl.results) {
        if (row.type !== "table_row") continue;
        rows.push(row.table_row.cells.map((c) => c.map((t) => t.plain_text).join("")));
      }
      md += '<table header-row="true">\n' + rows.map((r) => "<tr>\n" + r.map((c) => `<td>${c}</td>`).join("\n") + "\n</tr>\n").join("") + "</table>\n\n";
    }
    if (b.type === "toggle" || b.type === "details") {
      const kids = await notion.blocks.children.list({ block_id: b.id, page_size: 200 });
      const rich = b.type === "toggle" ? b.toggle.rich_text : (b.details?.rich_text ?? []);
      const head = rich.map((t) => t.plain_text).join("");
      let inner = "";
      for (const k of kids.results) {
        if (k.type === "table") {
          const tbl = await notion.blocks.children.list({ block_id: k.id, page_size: 200 });
          const rows = tbl.results.filter((r) => r.type === "table_row").map((r) => r.table_row.cells.map((c) => c.map((t) => t.plain_text).join("")));
          inner += '<table header-row="true">\n' + rows.map((r) => "<tr>\n" + r.map((c) => `<td>${c}</td>`).join("\n") + "\n</tr>\n").join("") + "</table>\n";
        }
      }
      md += `<details>\n<summary>${head}</summary>\n${inner}\n</details>\n`;
    }
  }
  out[p.key] = parsePeriod(md, p.label);
}

await mkdir(new URL("../src/data/", import.meta.url), { recursive: true });
await writeFile(new URL("../src/data/finance.json", import.meta.url), JSON.stringify(out, null, 2));
console.log("Wrote src/data/finance.json");
