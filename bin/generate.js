#!/usr/bin/env node
// generate.js — builds html/index.html + one page per season from a JSON data file and an HTML template
'use strict';

const fs           = require('fs');
const path         = require('path');
const { execSync } = require('child_process');

// ── CLI ──────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);

function flag(name) {
  const i = argv.indexOf(name);
  return (i !== -1 && argv[i + 1]) ? argv[i + 1] : null;
}

const dataPath     = flag('--data')        ?? path.resolve(__dirname, '..', 'src', 'seasons.json');
const templatePath = flag('--template')    ?? path.resolve(__dirname, '..', 'src', 'template.html');
const outputDir    = flag('--output-dir')  ?? path.resolve(__dirname, '..', 'html');

// ── LOAD DATA ────────────────────────────────────────────────────────────────

const data    = JSON.parse(fs.readFileSync(path.resolve(dataPath), 'utf8'));
const seasons = data.seasons ?? [];

if (!seasons.length) {
  process.stderr.write('Error: no seasons found in data file\n');
  process.exit(1);
}

// ── DATE HELPERS ─────────────────────────────────────────────────────────────

// Parse an ISO date string (YYYY-MM-DD) without timezone shifts
function parseISO(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatDE(s) {
  return parseISO(s).toLocaleDateString('de-DE', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });
}

function countdownLabel(item) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = parseISO(item.dateFrom);
  const end   = parseISO(item.dateTo);
  const daysLeft  = Math.round((end   - today) / 86_400_000);
  const daysUntil = Math.round((start - today) / 86_400_000);

  if (daysUntil > 0)  return `Ab ${formatDE(item.dateFrom)}`;
  if (daysLeft  > 1)  return `Noch ${daysLeft} Tage`;
  if (daysLeft === 1) return 'Morgen letzter Tag';
  if (daysLeft === 0) return 'Letzter Tag';
  return `${formatDE(item.dateFrom)}\u2013${formatDE(item.dateTo)}`;
}

// ── IMAGE HELPERS ─────────────────────────────────────────────────────────────

// "dir/image.png" → "dir/image.small.png"
function smallPath(imgPath) {
  const ext = path.extname(imgPath);
  return imgPath.slice(0, -ext.length) + '.small' + ext;
}

// Resize imgPath → smallPath at 400×300 using sips (macOS built-in).
// Skips if the small file already exists and is newer than the original.
function ensureSmall(imgPath) {
  const absOrig  = path.resolve(outputDir, imgPath);
  const absSmall = path.resolve(outputDir, smallPath(imgPath));
  const rel      = f => path.relative(process.cwd(), f);

  if (!fs.existsSync(absOrig)) {
    process.stderr.write(`⚠  not found, skipping: ${rel(absOrig)}\n`);
    return;
  }

  if (fs.existsSync(absSmall)) {
    const origMtime  = fs.statSync(absOrig).mtimeMs;
    const smallMtime = fs.statSync(absSmall).mtimeMs;
    if (smallMtime >= origMtime) {
      process.stdout.write(`–  ${rel(absSmall)} (up to date)\n`);
      return;
    }
  }

  execSync(
    `sips -z 300 400 ${JSON.stringify(absOrig)} --out ${JSON.stringify(absSmall)}`,
    { stdio: 'pipe' }
  );
  process.stdout.write(`→  ${rel(absSmall)}\n`);
}

// ── PREPROCESS: resize all images ────────────────────────────────────────────

fs.mkdirSync(path.resolve(outputDir), { recursive: true });

const uniqueImages = [...new Set(seasons.map(s => s.image))];
for (const img of uniqueImages) {
  ensureSmall(img);
}

// ── LOAD TEMPLATE ────────────────────────────────────────────────────────────

let tpl = fs.readFileSync(path.resolve(templatePath), 'utf8');

// Extract the per-item sub-template from a named HTML comment block, then
// strip that block from the main template so it doesn't appear in output.
const subMatch = tpl.match(/<!--\s*TEMPLATE:PAST_ITEM\s*([\s\S]*?)-->/);
const itemTpl  = subMatch?.[1]?.trim() ?? '';
if (subMatch) tpl = tpl.replace(subMatch[0], '');

// ── HELPERS ──────────────────────────────────────────────────────────────────

function fill(template, vars) {
  return template.replace(/{{(\w+)}}/g, (_, key) => vars[key] ?? '');
}

function artistLink(item) {
  if (!item.artist_url) return item.artist;
  return `<a href="${item.artist_url}" target="_blank" rel="noopener noreferrer">${item.artist}</a>`;
}

// "07/26" → "07-26.html"
function seasonFilename(seasonNumber) {
  return seasonNumber.replace('/', '-') + '.html';
}

function renderPastItem(item) {
  return fill(itemTpl, {
    IMAGE:        smallPath(item.image),   // thumbnail for the grid
    TITLE:        item.title,
    ARTIST:       item.artist,
    ARTIST_LINK:  artistLink(item),
    DESCRIPTION:  item.description ?? '',
    SEASON_NUM:   item.seasonNumber,
    PAGE_URL:     seasonFilename(item.seasonNumber),
    DATE_FROM:    formatDE(item.dateFrom),
    DATE_TO:      formatDE(item.dateTo),
  });
}

// ── PAGE GENERATOR ───────────────────────────────────────────────────────────

function generatePage(item, pastItems, filename, pageTitle) {
  const output = fill(tpl, {
    PAGE_TITLE:           pageTitle,
    SITE_TITLE:           data.siteTitle ?? '13 Jahreszeiten',
    CURRENT_IMAGE:        item.image,
    CURRENT_IMAGE_ALT:    `${item.title} \u2013 ${item.artist}`,
    CURRENT_TITLE:        item.title,
    CURRENT_ARTIST:       item.artist,
    CURRENT_ARTIST_LINK:  artistLink(item),
    CURRENT_DESCRIPTION:  item.description ?? '',
    SEASON_NUMBER:        item.seasonNumber,
    DATE_RANGE:           `${formatDE(item.dateFrom)}\u2013${formatDE(item.dateTo)}`,
    DAYS_REMAINING_LABEL: countdownLabel(item),
    PAST_WORKS:           pastItems.map(renderPastItem).join('\n'),
  });

  const outPath = path.join(path.resolve(outputDir), filename);
  fs.writeFileSync(outPath, output, 'utf8');
  process.stdout.write(`✓  ${path.relative(process.cwd(), outPath)}\n`);
}

// ── WRITE ────────────────────────────────────────────────────────────────────

const siteTitle = data.siteTitle ?? '13 Jahreszeiten';

// index.html — most recent season, site title as page title
generatePage(seasons[0], seasons, 'index.html', siteTitle);

// One page per season: episode N/M
for (let i = 0; i < seasons.length; i++) {
  generatePage(
    seasons[i],
    seasons.slice(i),
    seasonFilename(seasons[i].seasonNumber),
    `episode ${seasons[i].seasonNumber}`
  );
}
