#!/usr/bin/env node
// generate.js — clears html/, copies assets, then builds index.html + one page per work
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
const outputDir    = path.resolve(flag('--output-dir')  ?? path.resolve(__dirname, '..', 'html'));
const bilderDir    = path.resolve(flag('--bilder-dir')  ?? path.resolve(__dirname, '..', 'bilder'));
const srcDir       = path.resolve(path.dirname(dataPath));

// ── LOAD DATA ────────────────────────────────────────────────────────────────

const data  = JSON.parse(fs.readFileSync(path.resolve(dataPath), 'utf8'));
const works = data.works ?? [];

if (!works.length) {
  process.stderr.write('Error: no works found in data file\n');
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

// "image.png" → "image.small.png"
function smallPath(imgPath) {
  const ext = path.extname(imgPath);
  return imgPath.slice(0, -ext.length) + '.small' + ext;
}

// Copy a single image from bilderDir to outputDir
function copyImage(imgPath) {
  const src = path.join(bilderDir, imgPath);
  const dst = path.join(outputDir, imgPath);
  if (!fs.existsSync(src)) {
    process.stderr.write(`⚠  not found in bilder/: ${imgPath}\n`);
    return false;
  }
  fs.copyFileSync(src, dst);
  process.stdout.write(`→  bilder/${imgPath}\n`);
  return true;
}

// Resize outputDir/imgPath → outputDir/smallPath(imgPath) at 400×300 using sips (macOS built-in)
function resizeSmall(imgPath) {
  const absOrig  = path.join(outputDir, imgPath);
  const absSmall = path.join(outputDir, smallPath(imgPath));
  if (!fs.existsSync(absOrig)) return;
  execSync(
    `sips -z 300 400 ${JSON.stringify(absOrig)} --out ${JSON.stringify(absSmall)}`,
    { stdio: 'pipe' }
  );
  process.stdout.write(`→  ${smallPath(imgPath)} (400×300)\n`);
}

// ── STEP 1: clear output directory ───────────────────────────────────────────

fs.rmSync(outputDir, { recursive: true, force: true });
fs.mkdirSync(outputDir, { recursive: true });
process.stdout.write(`✓  cleared html/\n`);

// ── STEP 2: copy static files from src/ ──────────────────────────────────────

for (const file of ['robots.txt']) {
  const src = path.join(srcDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outputDir, file));
    process.stdout.write(`→  ${file}\n`);
  }
}

// ── STEP 3: copy + resize images from bilder/ ────────────────────────────────

const uniqueImages = [...new Set(works.map(w => w.fullSizeImage))];
for (const img of uniqueImages) {
  if (copyImage(img)) resizeSmall(img);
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
function episodeFilename(episode) {
  return episode.replace('/', '-') + '.html';
}

function renderPastItem(item) {
  return fill(itemTpl, {
    IMAGE:        smallPath(item.fullSizeImage),
    TITLE:        item.title,
    ARTIST:       item.artist,
    ARTIST_LINK:  artistLink(item),
    DESCRIPTION:  item.description ?? '',
    SEASON_NUM:   item.episode,
    PAGE_URL:     episodeFilename(item.episode),
    DATE_FROM:    formatDE(item.dateFrom),
    DATE_TO:      formatDE(item.dateTo),
  });
}

// ── STEP 4: generate HTML pages ───────────────────────────────────────────────

function generatePage(item, pastItems, filename, pageTitle) {
  const output = fill(tpl, {
    PAGE_TITLE:           pageTitle,
    SITE_TITLE:           data.siteTitle ?? '13 Jahreszeiten',
    CURRENT_IMAGE:        item.fullSizeImage,
    CURRENT_IMAGE_ALT:    `${item.title} \u2013 ${item.artist}`,
    CURRENT_TITLE:        item.title,
    CURRENT_ARTIST:       item.artist,
    CURRENT_ARTIST_LINK:  artistLink(item),
    CURRENT_DESCRIPTION:  item.description ?? '',
    SEASON_NUMBER:        item.episode,
    DATE_RANGE:           `${formatDE(item.dateFrom)}\u2013${formatDE(item.dateTo)}`,
    DAYS_REMAINING_LABEL: countdownLabel(item),
    PAST_WORKS:           pastItems.map(renderPastItem).join('\n'),
  });

  const outPath = path.join(outputDir, filename);
  fs.writeFileSync(outPath, output, 'utf8');
  process.stdout.write(`✓  ${filename}\n`);
}

const siteTitle = data.siteTitle ?? '13 Jahreszeiten';

// index.html — most recent work, site title as page title
generatePage(works[0], works, 'index.html', siteTitle);

// One page per work: episode N/M
for (let i = 0; i < works.length; i++) {
  generatePage(
    works[i],
    works.slice(i),
    episodeFilename(works[i].episode),
    `episode ${works[i].episode}`
  );
}
