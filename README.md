# finance-rekap

Rekap keuangan pribadi periode 24-ke-24, dibangun dengan Astro, data ditarik otomatis dari Notion.

## Cara kerja

- `scripts/sync-notion.mjs` — tarik isi halaman "Rekap Keuangan — Desember 2026" dan "Rekap Keuangan" (Nov) dari Notion API, parse jadi `src/data/finance.json`.
- `src/pages/index.astro` — render page statis dari JSON itu. Toggle 2 periode, grafik harian, kategori, cicilan/tetap, rekap per hari.

## Jalankan lokal

```bash
npm install
npm run dev        # http://localhost:4321
```

## Sync data dari Notion

Butuh Notion integration token (buat di notion.so/my-integrations, share kedua halaman Rekap Keuangan ke integration itu):

```bash
export NOTION_TOKEN=ntn_xxx
npm run sync       # menulis ulang src/data/finance.json
npm run build
```

## Deploy ke Vercel

1. Import repo ini di Vercel (framework preset: Astro — auto-detected).
2. Tambahkan env var `NOTION_TOKEN` di project settings.
3. Build command sudah di-set di `vercel.json`: `npm run sync && npm run build`, jadi tiap deploy data ke-tarik fresh dari Notion.
