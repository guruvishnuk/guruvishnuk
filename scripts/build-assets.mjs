// scripts/build-assets.mjs
// NIGHT SHIFT — Editorial Terminal + Isometric 3D SVG Generator
// Zero external dependencies. Generates all /assets/*.svg files.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ASSETS_DIR = path.resolve(ROOT_DIR, 'assets');
const CACHE_DIR = path.resolve(ROOT_DIR, '.github', 'cache');
const CACHE_FILE = path.resolve(CACHE_DIR, 'github-data.json');

if (!fs.existsSync(ASSETS_DIR)) fs.mkdirSync(ASSETS_DIR, { recursive: true });
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// NIGHT SHIFT DESIGN TOKENS
// ---------------------------------------------------------------------------
const T = {
  bg: '#06070B',
  panel: '#0C0F17',
  panel2: '#111522',
  line: '#1C2233',
  text: '#EEF0F7',
  muted: '#8A92AB',
  dim: '#565E78',
  vermilion: '#FF4D1C',
  amber: '#FFB020',
  cyan: '#2DE2E6',
  blue: '#4C6FFF',
  violet: '#9B6BFF',
  lime: '#B7F63B',
};

const FONT_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FONT_SERIF = "Georgia, 'Times New Roman', serif";
const FONT_MONO = "ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace";

const GITHUB_LOGIN = 'guruvishnuk';

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ---------------------------------------------------------------------------
// DATA LAYER: GitHub GraphQL/REST -> Cache -> Sample Fallback
// ---------------------------------------------------------------------------
function getSampleData() {
  const weeks = [];
  const baseDate = new Date('2026-07-01T00:00:00Z');
  for (let w = 0; w < 20; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(baseDate.getTime() + (w * 7 + d) * 86400000);
      const count = ((w * 7 + d * 3) % 9);
      days.push({ date: dt.toISOString().slice(0, 10), count });
    }
    weeks.push({ contributionDays: days });
  }
  return {
    source: 'SAMPLE',
    syncedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    user: {
      publicRepos: 18,
      followers: 24,
      totalStars: 42,
      totalCommits: 312,
      totalPRs: 28,
      totalContributions: 486,
      longestStreak: 19,
      currentStreak: 6,
      busiestDay: { date: '2026-09-14', count: 14 },
    },
    languages: [
      { name: 'TypeScript', count: 8, color: T.blue },
      { name: 'JavaScript', count: 5, color: T.amber },
      { name: 'Python', count: 3, color: T.cyan },
      { name: 'Java', count: 2, color: T.vermilion },
    ],
    repos: {
      codelab: { stars: 12, forks: 3, language: 'TypeScript' },
      'guruvishnu-portfolio': { stars: 15, forks: 4, language: 'TypeScript' },
      'Secure-e-voting-system-using-iris-recognization': { stars: 8, forks: 2, language: 'Python' },
      FreshBites_Foodrecipe: { stars: 7, forks: 1, language: 'TypeScript' },
    },
    weeks,
  };
}

function computeStreaks(weeks) {
  const allDays = weeks.flatMap((w) => w.contributionDays);
  let longest = 0;
  let current = 0;
  let running = 0;
  let busiest = { date: '—', count: 0 };

  for (const day of allDays) {
    if (day.count > busiest.count) {
      busiest = { date: day.date, count: day.count };
    }
    if (day.count > 0) {
      running++;
      if (running > longest) longest = running;
    } else {
      running = 0;
    }
  }
  for (let i = allDays.length - 1; i >= 0; i--) {
    if (allDays[i].count > 0) current++;
    else if (i < allDays.length - 1) break;
  }
  return { longest, current, busiest };
}

async function fetchGitHubData() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    if (fs.existsSync(CACHE_FILE)) {
      try {
        const cached = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
        cached.source = 'CACHE';
        console.log('ℹ No GITHUB_TOKEN found — using cached data.');
        return cached;
      } catch {
        // fall through
      }
    }
    console.log('ℹ No GITHUB_TOKEN and no cache — using clearly labelled SAMPLE data.');
    return getSampleData();
  }

  try {
    const query = `
      query($login: String!) {
        user(login: $login) {
          followers { totalCount }
          repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
            totalCount
            nodes {
              name
              stargazerCount
              forkCount
              primaryLanguage { name }
            }
          }
          contributionsCollection {
            totalCommitContributions
            totalPullRequestContributions
            contributionCalendar {
              totalContributions
              weeks {
                contributionDays {
                  date
                  contributionCount
                }
              }
            }
          }
        }
      }
    `;

    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'NightShift-Profile-Builder',
      },
      body: JSON.stringify({ query, variables: { login: GITHUB_LOGIN } }),
    });

    if (!res.ok) throw new Error(`GitHub GraphQL HTTP ${res.status}`);
    const json = await res.json();
    if (json.errors) throw new Error(json.errors[0].message);

    const u = json.data.user;
    const reposList = u.repositories.nodes || [];
    const totalStars = reposList.reduce((acc, r) => acc + (r.stargazerCount || 0), 0);

    const langMap = new Map();
    for (const r of reposList) {
      const lang = r.primaryLanguage?.name;
      if (lang) langMap.set(lang, (langMap.get(lang) || 0) + 1);
    }
    const langColors = [T.blue, T.cyan, T.amber, T.vermilion, T.violet];
    const languages = [...langMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count], idx) => ({ name, count, color: langColors[idx % langColors.length] }));

    const repos = {};
    for (const r of reposList) {
      repos[r.name] = {
        stars: r.stargazerCount,
        forks: r.forkCount,
        language: r.primaryLanguage?.name || 'Code',
      };
    }

    const rawWeeks = u.contributionsCollection.contributionCalendar.weeks || [];
    const weeks = rawWeeks.slice(-20).map((w) => ({
      contributionDays: w.contributionDays.map((d) => ({
        date: d.date,
        count: d.contributionCount,
      })),
    }));

    const { longest, current, busiest } = computeStreaks(weeks);

    const data = {
      source: 'LIVE',
      syncedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      user: {
        publicRepos: u.repositories.totalCount,
        followers: u.followers.totalCount,
        totalStars,
        totalCommits: u.contributionsCollection.totalCommitContributions,
        totalPRs: u.contributionsCollection.totalPullRequestContributions,
        totalContributions: u.contributionsCollection.contributionCalendar.totalContributions,
        longestStreak: longest,
        currentStreak: current,
        busiestDay: busiest,
      },
      languages,
      repos,
      weeks,
    };

    fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2), 'utf-8');
    console.log('✓ Fetched LIVE GitHub data and updated cache.');
    return data;
  } catch (err) {
    console.warn('⚠ GitHub API failed:', err.message);
    if (fs.existsSync(CACHE_FILE)) {
      const cached = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
      cached.source = 'CACHE';
      return cached;
    }
    return getSampleData();
  }
}

// ---------------------------------------------------------------------------
// SHARED SVG PRIMITIVES (NIGHT SHIFT SURFACE, GRID, GLOWS, ISOMETRIC CUBES)
// ---------------------------------------------------------------------------
function surfaceDefs(idPrefix, accentGlow = T.vermilion) {
  return `
  <defs>
    <pattern id="${idPrefix}-grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="${T.line}" stroke-width="0.7" opacity="0.55"/>
    </pattern>
    <radialGradient id="${idPrefix}-glow-tr" cx="92%" cy="10%" r="50%">
      <stop offset="0%" stop-color="${accentGlow}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${accentGlow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="${idPrefix}-glow-bl" cx="8%" cy="90%" r="50%">
      <stop offset="0%" stop-color="${T.blue}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${T.blue}" stop-opacity="0"/>
    </radialGradient>
    <filter id="${idPrefix}-neon" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="3.5" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>`;
}

function surfaceBg(idPrefix, w, h) {
  return `
  <rect width="${w}" height="${h}" rx="22" fill="${T.bg}"/>
  <rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="22" fill="${T.panel}" stroke="${T.line}" stroke-width="1"/>
  <rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="22" fill="url(#${idPrefix}-grid)"/>
  <rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="22" fill="url(#${idPrefix}-glow-tr)"/>
  <rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="22" fill="url(#${idPrefix}-glow-bl)"/>`;
}

function isoCube({
  x,
  y,
  size = 38,
  height = 28,
  topFill = '#1A2033',
  leftFill = '#111522',
  rightFill = '#090C14',
  stroke = T.line,
  strokeWidth = 1.2,
  label = '',
  labelFill = T.text,
  labelSize = 11,
  animate = null,
}) {
  const dx = size * 0.866025;
  const dy = size * 0.5;
  const h = height;

  const topPts = `${x},${y} ${x + dx},${y + dy} ${x},${y + 2 * dy} ${x - dx},${y + dy}`;
  const leftPts = `${x - dx},${y + dy} ${x},${y + 2 * dy} ${x},${y + 2 * dy + h} ${x - dx},${y + dy + h}`;
  const rightPts = `${x},${y + 2 * dy} ${x + dx},${y + dy} ${x + dx},${y + dy + h} ${x},${y + 2 * dy + h}`;

  const labelEl = label
    ? `<text x="${x}" y="${y + dy + 0.5}" text-anchor="middle" dominant-baseline="central" fill="${labelFill}" font-family="${FONT_MONO}" font-size="${labelSize}" font-weight="700" letter-spacing="0.5">${esc(label)}</text>`
    : '';

  const inner = `
    <polygon points="${leftPts}" fill="${leftFill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
    <polygon points="${rightPts}" fill="${rightFill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
    <polygon points="${topPts}" fill="${topFill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>
    ${labelEl}
  `;

  if (animate) {
    const { dy: animDy = -8, dur = '3.4s', delay = '0s' } = animate;
    return `<g>
      <animateTransform attributeName="transform" type="translate" values="0,0; 0,${animDy}; 0,0" dur="${dur}" begin="${delay}" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"/>
      ${inner}
    </g>`;
  }
  return `<g>${inner}</g>`;
}

function statusBadge(source, x, y) {
  const isLive = source === 'LIVE';
  const color = isLive ? T.lime : T.amber;
  const label = isLive ? 'LIVE' : source === 'CACHE' ? 'CACHED' : 'SAMPLE';
  return `
  <g transform="translate(${x}, ${y})">
    <rect width="78" height="22" rx="11" fill="${T.panel2}" stroke="${color}" stroke-width="1"/>
    <circle cx="14" cy="11" r="3.5" fill="${color}">
      ${isLive ? `<animate attributeName="opacity" values="1;0.3;1" dur="1.6s" repeatCount="indefinite"/>` : ''}
    </circle>
    <text x="24" y="15" font-family="${FONT_MONO}" font-size="10" font-weight="700" letter-spacing="1" fill="${color}">${label}</text>
  </g>`;
}

// ---------------------------------------------------------------------------
// 1. HERO.SVG (1200x540)
// ---------------------------------------------------------------------------
function buildHero() {
  const cx = 930;
  const tower = [
    isoCube({ x: cx, y: 340, size: 54, height: 34, topFill: '#1B2236', leftFill: '#111624', rightFill: '#0A0D16', stroke: T.blue, label: 'PostgreSQL', labelSize: 10, animate: { dy: -5, dur: '4.2s', delay: '0s' } }),
    isoCube({ x: cx - 80, y: 288, size: 46, height: 30, topFill: '#1B2236', leftFill: '#111624', rightFill: '#0A0D16', stroke: T.line, label: 'Node.js', labelSize: 10, animate: { dy: -6, dur: '3.8s', delay: '-0.8s' } }),
    isoCube({ x: cx + 80, y: 284, size: 46, height: 30, topFill: '#1B2236', leftFill: '#111624', rightFill: '#0A0D16', stroke: T.line, label: 'Python', labelSize: 10, animate: { dy: -6, dur: '4.0s', delay: '-1.5s' } }),
    isoCube({ x: cx, y: 238, size: 48, height: 32, topFill: '#1F2740', leftFill: '#13192B', rightFill: '#0B0E18', stroke: T.cyan, label: 'FastAPI', labelSize: 10, labelFill: T.cyan, animate: { dy: -7, dur: '3.6s', delay: '-2.1s' } }),
    isoCube({ x: cx - 80, y: 188, size: 48, height: 32, topFill: '#19244A', leftFill: '#121B38', rightFill: '#0B1024', stroke: T.blue, label: 'TypeScript', labelSize: 10, labelFill: T.text, animate: { dy: -8, dur: '3.3s', delay: '-1.1s' } }),
    isoCube({ x: cx + 80, y: 184, size: 48, height: 32, topFill: '#1F2740', leftFill: '#13192B', rightFill: '#0B0E18', stroke: T.violet, label: 'Three.js', labelSize: 10, labelFill: T.violet, animate: { dy: -8, dur: '3.5s', delay: '-2.8s' } }),
    isoCube({ x: cx, y: 132, size: 50, height: 34, topFill: '#1E2538', leftFill: '#141928', rightFill: '#0B0E17', stroke: T.text, label: 'Next.js', labelSize: 11, animate: { dy: -9, dur: '3.1s', delay: '-0.4s' } }),
    isoCube({ x: cx, y: 68, size: 54, height: 36, topFill: '#3B1810', leftFill: '#29100A', rightFill: '#1A0905', stroke: T.vermilion, strokeWidth: 1.8, label: 'React 19', labelSize: 11, labelFill: T.vermilion, animate: { dy: -10, dur: '2.9s', delay: '-1.8s' } }),
  ].join('\n');

  const stars = [
    [680, 95, 1.5, '2.4s'], [740, 140, 1, '3.1s'], [1110, 120, 1.8, '2.8s'],
    [1140, 290, 1.2, '3.5s'], [695, 380, 1.4, '2.9s'], [1095, 395, 1, '4.0s'],
  ].map(([sx, sy, sr, sd]) =>
    `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="${T.text}"><animate attributeName="opacity" values="0.2;0.9;0.2" dur="${sd}" repeatCount="indefinite"/></circle>`
  ).join('');

  const tickerText = 'REACT 19  ·  NEXT.JS 14  ·  TYPESCRIPT  ·  THREE.JS  ·  NODE.JS  ·  FASTAPI  ·  POSTGRESQL  ·  REDIS  ·  DOCKER  ·  ';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 540" width="100%" height="100%">
  ${surfaceDefs('hero', T.vermilion)}
  <defs>
    <clipPath id="hero-term-1"><rect x="0" y="-18" width="540" height="26"><animate attributeName="width" from="0" to="540" dur="1.2s" begin="0.2s" fill="freeze"/></rect></clipPath>
    <clipPath id="hero-term-2"><rect x="0" y="-18" width="540" height="26"><animate attributeName="width" from="0" to="540" dur="1.2s" begin="0.9s" fill="freeze"/></rect></clipPath>
    <clipPath id="hero-term-3"><rect x="0" y="-18" width="540" height="26"><animate attributeName="width" from="0" to="540" dur="1.2s" begin="1.6s" fill="freeze"/></rect></clipPath>
    <clipPath id="hero-ticker-clip"><rect x="32" y="486" width="1136" height="34"/></clipPath>
  </defs>
  ${surfaceBg('hero', 1200, 540)}

  <!-- Fake Terminal Window Bar -->
  <g id="terminal-bar">
    <path d="M 1 22 Q 1 1 22 1 L 1178 1 Q 1199 1 1199 22 L 1199 42 L 1 42 Z" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
    <circle cx="28" cy="21" r="5.5" fill="${T.vermilion}"/>
    <circle cx="48" cy="21" r="5.5" fill="${T.amber}"/>
    <circle cx="68" cy="21" r="5.5" fill="${T.lime}"/>
    <text x="600" y="25" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" font-weight="600" letter-spacing="2" fill="${T.muted}">guruvishnu@night-shift: ~/profile — zsh</text>
    <text x="1168" y="25" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" letter-spacing="1.5" fill="${T.dim}">PUNE, IN</text>
  </g>

  <!-- Left Column -->
  <g transform="translate(48, 86)">
    <text x="0" y="0" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">00 — MISSION CONTROL // FRONTEND &amp; FULL-STACK</text>

    <text x="-3" y="74" font-family="${FONT_SANS}" font-size="74" font-weight="800" letter-spacing="-3.5" fill="${T.text}">Guruvishnu</text>
    <text x="-3" y="144" font-family="${FONT_SANS}" font-size="74" font-weight="800" letter-spacing="-3.5" fill="${T.text}">Kajagar</text>

    <text x="0" y="186" font-family="${FONT_SERIF}" font-size="20" font-style="italic" fill="${T.muted}">Engineering high-precision interfaces, 3D web systems, and resilient APIs.</text>

    <!-- 3-Line Typed Terminal -->
    <g transform="translate(0, 212)">
      <rect width="560" height="122" rx="14" fill="${T.bg}" stroke="${T.line}" stroke-width="1"/>
      <g transform="translate(20, 30)">
        <text x="0" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${T.cyan}">$ whoami</text>
        <text x="86" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${T.text}">Frontend Developer @ CandorWorks</text>
        <animate attributeName="opacity" from="0.3" to="1" dur="0.6s" begin="0.1s" fill="freeze"/>
      </g>
      <g transform="translate(20, 62)">
        <text x="0" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${T.amber}">$ now --building</text>
        <text x="148" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${T.text}">Node · Postgres · Redis · Docker</text>
        <animate attributeName="opacity" from="0.3" to="1" dur="0.6s" begin="0.5s" fill="freeze"/>
      </g>
      <g transform="translate(20, 94)">
        <text x="0" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${T.lime}">$ status</text>
        <text x="86" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${T.text}">Open to Frontend / Full-Stack roles</text>
        <animate attributeName="opacity" from="0.3" to="1" dur="0.6s" begin="0.9s" fill="freeze"/>
      </g>
      <!-- Blinking Cursor -->
      <rect x="442" y="82" width="8" height="15" fill="${T.vermilion}">
        <animate attributeName="opacity" values="1;0;1" dur="1s" repeatCount="indefinite"/>
      </rect>
    </g>
  </g>

  <!-- Right Isometric Tower -->
  <g id="hero-iso-tower">
    ${stars}
    <ellipse cx="${cx}" cy="445" rx="170" ry="32" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
    ${tower}
  </g>

  <!-- Bottom Scrolling Stack Ticker -->
  <line x1="1" y1="482" x2="1199" y2="482" stroke="${T.line}" stroke-width="1"/>
  <g clip-path="url(#hero-ticker-clip)">
    <g>
      <animateTransform attributeName="transform" type="translate" from="0,0" to="-820,0" dur="22s" repeatCount="indefinite"/>
      <text x="32" y="510" font-family="${FONT_MONO}" font-size="11.5" font-weight="700" letter-spacing="2" fill="${T.muted}">${esc(tickerText + tickerText)}</text>
    </g>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 2. ABOUT.SVG (1200x360) — Neofetch-style card
// ---------------------------------------------------------------------------
function buildAbout() {
  const rows = [
    ['role', 'Frontend Developer @ CandorWorks (Pune, IN)', T.text],
    ['shipped', 'Alacrity Trade (logistics UI) · Talent Eval Platform', T.text],
    ['award', 'Best Coder of the Week (Java) @ J Spiders', T.amber],
    ['stack', 'React 19 · Next.js 14 · TypeScript · Three.js · FastAPI', T.cyan],
    ['now', '12-Week Backend Mastery (Node · Postgres · Redis · Docker)', T.violet],
    ['quality', '96+ Lighthouse · WCAG 2.1 AA · Zero runtime waste', T.text],
    ['status', 'Open to Frontend & Full-Stack roles (Pune / BLR / Remote)', T.lime],
  ];

  const rowsMarkup = rows.map(([k, v, col], i) => {
    const y = 112 + i * 32;
    const delay = (0.15 * i).toFixed(2) + 's';
    return `
    <g transform="translate(410, ${y})">
      <text x="0" y="0" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="1.5" fill="${T.vermilion}">${esc(k.padEnd(9, ' '))}</text>
      <text x="105" y="0" font-family="${FONT_MONO}" font-size="12.5" fill="${col}">
        ${esc(v)}
        <animate attributeName="opacity" from="0.25" to="1" dur="0.5s" begin="${delay}" fill="freeze"/>
      </text>
    </g>`;
  }).join('\n');

  const logoCube = isoCube({
    x: 200,
    y: 118,
    size: 72,
    height: 52,
    topFill: '#241410',
    leftFill: '#180D0B',
    rightFill: '#0F0807',
    stroke: T.vermilion,
    strokeWidth: 1.8,
    label: 'GK',
    labelSize: 22,
    labelFill: T.vermilion,
    animate: { dy: -8, dur: '3.6s', delay: '0s' },
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" width="100%" height="100%">
  ${surfaceDefs('about', T.blue)}
  ${surfaceBg('about', 1200, 360)}

  <!-- Section Header -->
  <text x="48" y="46" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">01 — ABOUT // NEOFETCH</text>
  <text x="1152" y="46" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="600" letter-spacing="1.5" fill="${T.dim}">SYSTEM_PROFILE.TS</text>
  <line x1="48" y1="62" x2="1152" y2="62" stroke="${T.line}" stroke-width="1"/>

  <!-- Left Iso Logo Cube -->
  <g id="about-logo">
    <ellipse cx="200" cy="285" rx="88" ry="18" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
    ${logoCube}
    <text x="200" y="324" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="2" fill="${T.muted}">GURUVISHNU.DEV</text>
  </g>

  <!-- Vertical Divider -->
  <line x1="365" y1="86" x2="365" y2="324" stroke="${T.line}" stroke-width="1" stroke-dasharray="4 4"/>

  <!-- Right Key/Value Rows -->
  ${rowsMarkup}
</svg>`;
}

// ---------------------------------------------------------------------------
// 3. NUMBERS.SVG (1200x200) — 4 Metric Tiles + Self-Drawing Sparklines
// ---------------------------------------------------------------------------
function buildNumbers() {
  const tiles = [
    { label: 'API CALLS', val: '−60%', sub: 'debounced search pipeline', color: T.vermilion, path: 'M 0 12 L 35 16 L 70 28 L 105 32 L 140 42 L 180 46' },
    { label: 'BUNDLE SIZE', val: '−35%', sub: 'route & lazy code-split', color: T.cyan, path: 'M 0 14 L 40 20 L 80 22 L 120 36 L 160 40 L 180 44' },
    { label: 'DEV VELOCITY', val: '+40%', sub: '12+ reusable UI primitives', color: T.blue, path: 'M 0 44 L 35 38 L 70 30 L 105 24 L 140 16 L 180 10' },
    { label: 'LIGHTHOUSE', val: '96+', sub: 'WCAG 2.1 AA compliant', color: T.lime, path: 'M 0 38 L 35 32 L 70 24 L 105 18 L 140 14 L 180 10' },
  ];

  const cards = tiles.map((t, i) => {
    const x = 32 + i * 288;
    return `
    <g transform="translate(${x}, 24)">
      <rect width="270" height="152" rx="16" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
      <text x="22" y="32" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" letter-spacing="2" fill="${T.muted}">${esc(t.label)}</text>
      <text x="22" y="84" font-family="${FONT_SANS}" font-size="46" font-weight="800" letter-spacing="-2" fill="${t.color}" filter="url(#num-neon)">${esc(t.val)}</text>
      <text x="22" y="108" font-family="${FONT_SANS}" font-size="12" fill="${T.muted}">${esc(t.sub)}</text>
      <g transform="translate(22, 118)">
        <path d="${t.path}" fill="none" stroke="${t.color}" stroke-width="2" stroke-linecap="round" stroke-dasharray="260" stroke-dashoffset="260">
          <animate attributeName="stroke-dashoffset" from="260" to="0" dur="1.8s" begin="${(i * 0.25).toFixed(2)}s" fill="freeze"/>
        </path>
      </g>
    </g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 200" width="100%" height="100%">
  ${surfaceDefs('num', T.cyan)}
  ${surfaceBg('num', 1200, 200)}
  ${cards}
</svg>`;
}

// ---------------------------------------------------------------------------
// 4. LIVE.SVG (1200x260) — Real GitHub Telemetry
// ---------------------------------------------------------------------------
function buildLive(data) {
  const u = data.user;
  const stats = [
    ['REPOS', u.publicRepos, T.text],
    ['STARS', u.totalStars, T.amber],
    ['FOLLOWERS', u.followers, T.cyan],
    ['COMMITS', u.totalCommits, T.vermilion],
    ['PULL REQS', u.totalPRs, T.violet],
    ['CONTRIBS', u.totalContributions, T.lime],
  ];

  const statBoxes = stats.map(([label, val, col], i) => {
    const x = 48 + i * 186;
    return `
    <g transform="translate(${x}, 82)">
      <rect width="172" height="84" rx="14" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
      <text x="18" y="28" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" letter-spacing="1.8" fill="${T.muted}">${label}</text>
      <text x="18" y="66" font-family="${FONT_SANS}" font-size="34" font-weight="800" letter-spacing="-1.5" fill="${col}">${val}</text>
    </g>`;
  }).join('\n');

  const totalLangRepos = data.languages.reduce((acc, l) => acc + l.count, 0) || 1;
  const barWidth = 1104;
  let curX = 0;
  const barSegments = data.languages.map((l) => {
    const w = Math.max(12, Math.round((l.count / totalLangRepos) * barWidth));
    const seg = `<rect x="${curX}" y="0" width="${w - 3}" height="10" rx="3" fill="${l.color}"/>`;
    curX += w;
    return seg;
  }).join('');

  let legX = 48;
  const langLegend = data.languages.map((l) => {
    const item = `
    <g transform="translate(${legX}, 222)">
      <circle cx="5" cy="-4" r="4.5" fill="${l.color}"/>
      <text x="16" y="0" font-family="${FONT_MONO}" font-size="11.5" font-weight="600" fill="${T.text}">${esc(l.name)} <tspan fill="${T.muted}">(${l.count})</tspan></text>
    </g>`;
    legX += l.name.length * 8 + 76;
    return item;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 260" width="100%" height="100%">
  ${surfaceDefs('live', T.lime)}
  ${surfaceBg('live', 1200, 260)}

  <!-- Header -->
  <text x="48" y="46" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">02 — LIVE // GITHUB TELEMETRY</text>
  ${statusBadge(data.source, 340, 30)}
  <text x="1152" y="46" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${T.muted}">synced ${esc(data.syncedAt)}</text>
  <line x1="48" y1="62" x2="1152" y2="62" stroke="${T.line}" stroke-width="1"/>

  ${statBoxes}

  <!-- Language Bar -->
  <g transform="translate(48, 188)">
    ${barSegments}
  </g>
  ${langLegend}
</svg>`;
}

// ---------------------------------------------------------------------------
// 5. SKYLINE.SVG (1200x380) — Isometric 3D City Contribution Calendar
// ---------------------------------------------------------------------------
function buildSkyline(data) {
  const weeks = data.weeks.slice(-20);
  const originX = 330;
  const originY = 128;
  const dx = 14;
  const dy = 7.5;

  let bars = '';
  for (let w = 0; w < weeks.length; w++) {
    const days = weeks[w].contributionDays || [];
    for (let d = 0; d < days.length; d++) {
      const count = days[d].count || 0;
      const bx = originX + (w - d) * dx;
      const by = originY + (w + d) * dy;
      const h = count === 0 ? 4 : Math.min(74, 8 + count * 6.5);

      let topFill = '#181E30';
      let leftFill = '#101420';
      let rightFill = '#090C14';
      let stroke = T.line;

      if (count >= 8) {
        topFill = T.vermilion; leftFill = '#C23510'; rightFill = '#7D2008'; stroke = '#FF7852';
      } else if (count >= 4) {
        topFill = T.cyan; leftFill = '#1EA3A6'; rightFill = '#136B6E'; stroke = T.cyan;
      } else if (count >= 1) {
        topFill = T.blue; leftFill = '#3550BA'; rightFill = '#22337A'; stroke = T.blue;
      }

      const topY = by - h;
      const topPts = `${bx},${topY} ${bx + dx},${topY + dy} ${bx},${topY + 2 * dy} ${bx - dx},${topY + dy}`;
      const leftPts = `${bx - dx},${topY + dy} ${bx},${topY + 2 * dy} ${bx},${by + 2 * dy} ${bx - dx},${by + dy}`;
      const rightPts = `${bx},${topY + 2 * dy} ${bx + dx},${topY + dy} ${bx + dx},${by + dy} ${bx},${by + 2 * dy}`;

      bars += `<polygon points="${leftPts}" fill="${leftFill}" stroke="${stroke}" stroke-width="0.6"/>`;
      bars += `<polygon points="${rightPts}" fill="${rightFill}" stroke="${stroke}" stroke-width="0.6"/>`;
      bars += `<polygon points="${topPts}" fill="${topFill}" stroke="${stroke}" stroke-width="0.6"/>`;
    }
  }

  const u = data.user;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 380" width="100%" height="100%">
  ${surfaceDefs('sky', T.cyan)}
  <defs>
    <linearGradient id="sky-sweep" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${T.cyan}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${T.cyan}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="${T.cyan}" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="sky-clip"><rect x="48" y="72" width="760" height="280" rx="14"/></clipPath>
  </defs>
  ${surfaceBg('sky', 1200, 380)}

  <!-- Header -->
  <text x="48" y="46" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">03 — SKYLINE // 3D CONTRIBUTION CITY</text>
  ${statusBadge(data.source, 390, 30)}
  <text x="1152" y="46" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${T.dim}">LAST 20 WEEKS</text>
  <line x1="48" y1="62" x2="1152" y2="62" stroke="${T.line}" stroke-width="1"/>

  <!-- Isometric City -->
  <g clip-path="url(#sky-clip)">
    ${bars}
    <rect x="-180" y="72" width="180" height="280" fill="url(#sky-sweep)">
      <animate attributeName="x" from="-180" to="860" dur="5.5s" repeatCount="indefinite"/>
    </rect>
  </g>

  <!-- Right Metrics Panel -->
  <g transform="translate(830, 82)">
    <rect width="322" height="266" rx="16" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
    <text x="24" y="34" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="2" fill="${T.muted}">TELEMETRY SUMMARY</text>
    <line x1="24" y1="48" x2="298" y2="48" stroke="${T.line}" stroke-width="1"/>

    <text x="24" y="82" font-family="${FONT_MONO}" font-size="11" fill="${T.muted}">TOTAL CONTRIBUTIONS</text>
    <text x="298" y="82" text-anchor="end" font-family="${FONT_SANS}" font-size="22" font-weight="800" fill="${T.text}">${u.totalContributions}</text>

    <text x="24" y="122" font-family="${FONT_MONO}" font-size="11" fill="${T.muted}">LONGEST STREAK</text>
    <text x="298" y="122" text-anchor="end" font-family="${FONT_SANS}" font-size="22" font-weight="800" fill="${T.amber}">${u.longestStreak}d</text>

    <text x="24" y="162" font-family="${FONT_MONO}" font-size="11" fill="${T.muted}">CURRENT STREAK</text>
    <text x="298" y="162" text-anchor="end" font-family="${FONT_SANS}" font-size="22" font-weight="800" fill="${T.lime}">${u.currentStreak}d</text>

    <text x="24" y="202" font-family="${FONT_MONO}" font-size="11" fill="${T.muted}">BUSIEST DAY</text>
    <text x="298" y="202" text-anchor="end" font-family="${FONT_MONO}" font-size="13" font-weight="700" fill="${T.vermilion}">${u.busiestDay.count} (${esc(u.busiestDay.date)})</text>

    <!-- Legend -->
    <g transform="translate(24, 236)">
      <text x="0" y="0" font-family="${FONT_MONO}" font-size="10" fill="${T.dim}">LESS</text>
      <rect x="38" y="-9" width="12" height="12" rx="3" fill="#181E30" stroke="${T.line}"/>
      <rect x="56" y="-9" width="12" height="12" rx="3" fill="${T.blue}"/>
      <rect x="74" y="-9" width="12" height="12" rx="3" fill="${T.cyan}"/>
      <rect x="92" y="-9" width="12" height="12" rx="3" fill="${T.vermilion}"/>
      <text x="112" y="0" font-family="${FONT_MONO}" font-size="10" fill="${T.dim}">MORE</text>
    </g>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 6. PROJECT CARDS (580x270 each)
// ---------------------------------------------------------------------------
function buildProjectCard({ id, index, title, tag, desc1, desc2, metric, stack, accent, cubeLabel, repoStats, source }) {
  let chipX = 28;
  const chips = stack.map((s) => {
    const w = s.length * 7.6 + 18;
    const x = chipX;
    chipX += w + 8;
    return `
    <g transform="translate(${x}, 218)">
      <rect width="${w}" height="24" rx="6" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
      <text x="${w / 2}" y="16" text-anchor="middle" font-family="${FONT_MONO}" font-size="10.5" font-weight="600" fill="${T.text}">${esc(s)}</text>
    </g>`;
  }).join('');

  const icon = isoCube({
    x: 48, y: 26, size: 20, height: 14,
    topFill: '#1B2236', leftFill: '#111624', rightFill: '#0A0D16',
    stroke: accent, strokeWidth: 1.4, label: cubeLabel, labelSize: 8.5, labelFill: accent,
  });

  const repoMeta = repoStats
    ? `<text x="552" y="42" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="600" fill="${T.muted}">★ ${repoStats.stars}  ·  ⑂ ${repoStats.forks}  ·  ${esc(repoStats.language)}${source === 'SAMPLE' ? ' (SAMPLE)' : ''}</text>`
    : `<text x="552" y="42" text-anchor="end" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="1.5" fill="${T.dim}">[ ${index} ]</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 270" width="100%" height="100%">
  ${surfaceDefs(id, accent)}
  <defs>
    <linearGradient id="${id}-sheen" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${T.text}" stop-opacity="0"/>
      <stop offset="50%" stop-color="${T.text}" stop-opacity="0.05"/>
      <stop offset="100%" stop-color="${T.text}" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="${id}-clip"><rect width="580" height="270" rx="22"/></clipPath>
  </defs>
  ${surfaceBg(id, 580, 270)}

  <g clip-path="url(#${id}-clip)">
    <rect x="-200" y="0" width="180" height="270" fill="url(#${id}-sheen)">
      <animate attributeName="x" from="-200" to="680" dur="6s" repeatCount="indefinite"/>
    </rect>
  </g>

  ${icon}

  <g transform="translate(84, 26)">
    <rect width="196" height="22" rx="6" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
    <text x="10" y="15" font-family="${FONT_MONO}" font-size="10" font-weight="700" letter-spacing="1" fill="${accent}">● ${esc(tag)}</text>
  </g>

  ${repoMeta}

  <text x="28" y="92" font-family="${FONT_SANS}" font-size="25" font-weight="800" letter-spacing="-0.8" fill="${T.text}">${esc(title)}</text>
  <text x="28" y="120" font-family="${FONT_SANS}" font-size="13" fill="${T.muted}">${esc(desc1)}</text>
  <text x="28" y="140" font-family="${FONT_SANS}" font-size="13" fill="${T.muted}">${esc(desc2)}</text>

  <!-- Metric Strip -->
  <g transform="translate(28, 162)">
    <rect width="524" height="36" rx="8" fill="${T.bg}" stroke="${T.line}" stroke-width="1"/>
    <text x="14" y="22" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="1" fill="${accent}">${esc(metric)}</text>
  </g>

  ${chips}
</svg>`;
}

// ---------------------------------------------------------------------------
// 7. STACK.SVG (1200x380) — Orbital Diagram + Legend
// ---------------------------------------------------------------------------
function buildStack() {
  const cx = 340;
  const cy = 205;

  function orbitPill(r, angleDeg, label, color) {
    const rad = (angleDeg * Math.PI) / 180;
    const px = Math.round(r * Math.cos(rad));
    const py = Math.round(r * 0.62 * Math.sin(rad));
    const w = label.length * 7.5 + 20;
    return `
    <g transform="translate(${px}, ${py})">
      <rect x="${-w / 2}" y="-13" width="${w}" height="26" rx="13" fill="${T.panel2}" stroke="${color}" stroke-width="1.2"/>
      <text x="0" y="4" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" font-weight="700" fill="${T.text}">${esc(label)}</text>
    </g>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 380" width="100%" height="100%">
  ${surfaceDefs('stack', T.violet)}
  ${surfaceBg('stack', 1200, 380)}

  <text x="48" y="46" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">04 — STACK // ORBITAL ARCHITECTURE</text>
  <text x="1152" y="46" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${T.dim}">3 CONCENTRIC RINGS</text>
  <line x1="48" y1="62" x2="1152" y2="62" stroke="${T.line}" stroke-width="1"/>

  <!-- Orbital Rings -->
  <g transform="translate(${cx}, ${cy})">
    <ellipse cx="0" cy="0" rx="235" ry="145" fill="none" stroke="${T.line}" stroke-width="1" stroke-dasharray="4 4"/>
    <ellipse cx="0" cy="0" rx="165" ry="102" fill="none" stroke="${T.line}" stroke-width="1" stroke-dasharray="4 4"/>
    <ellipse cx="0" cy="0" rx="95" ry="59" fill="none" stroke="${T.line}" stroke-width="1"/>

    <!-- Pulsing Core -->
    <circle cx="0" cy="0" r="24" fill="${T.panel2}" stroke="${T.vermilion}" stroke-width="2">
      <animate attributeName="r" values="22;26;22" dur="2.8s" repeatCount="indefinite"/>
    </circle>
    <text x="0" y="4" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" font-weight="700" fill="${T.vermilion}">CORE</text>

    <!-- Ring 1: Client -->
    ${orbitPill(95, 20, 'React 19', T.vermilion)}
    ${orbitPill(95, 160, 'Next.js 14', T.vermilion)}
    ${orbitPill(95, 270, 'TypeScript', T.vermilion)}

    <!-- Ring 2: Services -->
    ${orbitPill(165, 45, 'Node.js', T.cyan)}
    ${orbitPill(165, 195, 'FastAPI', T.cyan)}
    ${orbitPill(165, 315, 'Three.js', T.cyan)}

    <!-- Ring 3: Data + Cloud -->
    ${orbitPill(235, 10, 'PostgreSQL', T.blue)}
    ${orbitPill(235, 130, 'Redis', T.blue)}
    ${orbitPill(235, 230, 'Docker', T.blue)}
    ${orbitPill(235, 330, 'GitHub CI', T.blue)}
  </g>

  <!-- Right Legend Column -->
  <g transform="translate(660, 88)">
    <rect width="492" height="254" rx="16" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>

    <g transform="translate(26, 36)">
      <circle cx="6" cy="-4" r="5" fill="${T.vermilion}"/>
      <text x="22" y="0" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="1.5" fill="${T.vermilion}">CLIENT &amp; 3D</text>
      <text x="22" y="22" font-family="${FONT_SANS}" font-size="13.5" fill="${T.text}">React 19 · Next.js 14 · TypeScript · Three.js · R3F · Tailwind v4</text>
    </g>

    <g transform="translate(26, 114)">
      <circle cx="6" cy="-4" r="5" fill="${T.cyan}"/>
      <text x="22" y="0" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="1.5" fill="${T.cyan}">SERVICES &amp; APIS</text>
      <text x="22" y="22" font-family="${FONT_SANS}" font-size="13.5" fill="${T.text}">Node.js · Express · FastAPI · Python · Java · Django · REST</text>
    </g>

    <g transform="translate(26, 192)">
      <circle cx="6" cy="-4" r="5" fill="${T.blue}"/>
      <text x="22" y="0" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="1.5" fill="${T.blue}">DATA &amp; INFRA</text>
      <text x="22" y="22" font-family="${FONT_SANS}" font-size="13.5" fill="${T.text}">PostgreSQL · Redis · Prisma · Docker · GitHub Actions · Vitest</text>
    </g>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 8. ROADMAP.SVG (1200x360) — 12-Week Isometric Staircase
// ---------------------------------------------------------------------------
function buildRoadmap() {
  const steps = [
    ['01', 'Node Core', true], ['02', 'Postgres', false], ['03', 'Auth', false],
    ['04', 'Zod', false], ['05', 'Testing', false], ['06', 'Adv SQL', false],
    ['07', 'Redis', false], ['08', 'S3 / R2', false], ['09', 'BullMQ', false],
    ['10', 'Socket.IO', false], ['11', 'Docker', false], ['12', 'CI / CD', false],
  ];

  const startX = 68;
  const stepW = 90;
  const baseGroundY = 200;

  const stairs = steps.map(([wk, label, active], i) => {
    const x = startX + i * stepW;
    const topY = baseGroundY - i * 5.5;
    const h = 22 + i * 5.5;
    const cube = isoCube({
      x, y: topY, size: 36, height: h,
      topFill: active ? '#3B1810' : '#181E30',
      leftFill: active ? '#29100A' : '#101420',
      rightFill: active ? '#1A0905' : '#090C14',
      stroke: active ? T.vermilion : T.line,
      strokeWidth: active ? 1.8 : 1.1,
      label: `W${wk}`, labelSize: 10.5, labelFill: active ? T.vermilion : T.text,
    });

    const flag = active ? `
      <g transform="translate(${x}, ${topY - 26})">
        <line x1="0" y1="0" x2="0" y2="22" stroke="${T.vermilion}" stroke-width="2"/>
        <circle cx="0" cy="0" r="5" fill="${T.vermilion}">
          <animate attributeName="r" values="4;6.5;4" dur="1.6s" repeatCount="indefinite"/>
        </circle>
        <rect x="10" y="-12" width="98" height="20" rx="5" fill="${T.panel2}" stroke="${T.vermilion}" stroke-width="1"/>
        <text x="18" y="2" font-family="${FONT_MONO}" font-size="9.5" font-weight="700" letter-spacing="1" fill="${T.vermilion}">IN PROGRESS</text>
      </g>` : '';

    return `
      ${cube}
      ${flag}
      <text x="${x}" y="294" text-anchor="middle" font-family="${FONT_MONO}" font-size="11" font-weight="700" fill="${active ? T.vermilion : T.muted}">${esc(label)}</text>
    `;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" width="100%" height="100%">
  ${surfaceDefs('road', T.vermilion)}
  ${surfaceBg('road', 1200, 360)}

  <text x="48" y="46" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">05 — NOW // 12-WEEK BACKEND MASTERY</text>
  <text x="1152" y="46" text-anchor="end" font-family="${FONT_MONO}" font-size="11" fill="${T.dim}">GURUVISHNUK/BACKEND-MASTERY</text>
  <line x1="48" y1="62" x2="1152" y2="62" stroke="${T.line}" stroke-width="1"/>

  ${stairs}

  <!-- Progress Bar -->
  <g transform="translate(48, 320)">
    <rect width="1104" height="10" rx="5" fill="${T.panel2}" stroke="${T.line}" stroke-width="1"/>
    <rect width="92" height="10" rx="5" fill="${T.vermilion}"/>
    <text x="0" y="26" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="${T.muted}">WEEK 01 / 12 — NODE INTERNALS, EVENT LOOP &amp; STRICT-TS EXPRESS</text>
    <text x="1104" y="26" text-anchor="end" font-family="${FONT_MONO}" font-size="10.5" font-weight="700" fill="${T.vermilion}">8% COMPLETE</text>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// 9. CONTACT.SVG (1200x220)
// ---------------------------------------------------------------------------
function buildContact() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 220" width="100%" height="100%">
  ${surfaceDefs('contact', T.vermilion)}
  ${surfaceBg('contact', 1200, 220)}

  <text x="48" y="46" font-family="${FONT_MONO}" font-size="12" font-weight="700" letter-spacing="2.5" fill="${T.vermilion}">06 — CONTACT // AVAILABLE IMMEDIATELY</text>
  <text x="48" y="106" font-family="${FONT_SANS}" font-size="42" font-weight="800" letter-spacing="-1.5" fill="${T.text}">Let's build something worth shipping.</text>
  <text x="48" y="142" font-family="${FONT_SERIF}" font-size="18" font-style="italic" fill="${T.muted}">Open to Frontend &amp; Full-Stack roles · Pune · Bangalore · Remote</text>

  <!-- Pulsing Ring + Email CTA Card -->
  <g transform="translate(820, 56)">
    <circle cx="-30" cy="54" r="10" fill="none" stroke="${T.lime}" stroke-width="2">
      <animate attributeName="r" values="8;16;8" dur="2.2s" repeatCount="indefinite"/>
      <animate attributeName="opacity" values="0.9;0.1;0.9" dur="2.2s" repeatCount="indefinite"/>
    </circle>
    <circle cx="-30" cy="54" r="4.5" fill="${T.lime}"/>

    <rect width="332" height="108" rx="16" fill="${T.panel2}" stroke="${T.vermilion}" stroke-width="1.5"/>
    <text x="24" y="36" font-family="${FONT_MONO}" font-size="11" font-weight="700" letter-spacing="2" fill="${T.vermilion}">DIRECT TRANSMISSION</text>
    <text x="24" y="66" font-family="${FONT_MONO}" font-size="15" font-weight="700" fill="${T.text}">guruvishnu1927@gmail.com</text>
    <text x="24" y="90" font-family="${FONT_SANS}" font-size="12" fill="${T.muted}">Click card to open mail client →</text>
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
async function main() {
  console.log('--- Building NIGHT SHIFT Editorial Isometric Assets ---');
  const data = await fetchGitHubData();

  const cards = [
    {
      filename: 'codelab-card.svg', id: 'c1', index: '01', title: 'CodeLab',
      tag: 'FLAGSHIP · SANDBOX ENGINE',
      desc1: 'Interactive coding platform running untrusted code in isolated micro-sandboxes.',
      desc2: 'Auth.js OAuth + HS256 JWTs verified across Next.js and FastAPI with zero cold-start.',
      metric: '0.5 vCPU · 128 MB RAM · NO NETWORK · 5s TIMEOUT',
      stack: ['Next.js 14', 'TypeScript', 'FastAPI', 'PostgreSQL', 'Three.js'],
      accent: T.vermilion, cubeLabel: 'CL', repoKey: 'codelab',
    },
    {
      filename: 'portfolio-card.svg', id: 'c2', index: '02', title: '3D Developer Portfolio',
      tag: 'WEBGL · LIVE TELEMETRY',
      desc1: 'Immersive WebGL galaxy with live GitHub API telemetry and orbital skills visualizer.',
      desc2: 'Component sandbox, embedded Gemini assistant, Lenis inertia scrolling.',
      metric: '96+ LIGHTHOUSE · LIVE GITHUB API DASHBOARD',
      stack: ['React 19', 'R3F', 'TypeScript', 'Tailwind v4', 'Vite'],
      accent: T.cyan, cubeLabel: '3D', repoKey: 'guruvishnu-portfolio',
    },
    {
      filename: 'alacrity-card.svg', id: 'c3', index: '03', title: 'Alacrity Trade Platform',
      tag: 'PRODUCTION · CANDORWORKS',
      desc1: 'Real-time India-to-global logistics UI built for high-volume trade workflows.',
      desc2: 'Debounced search pipeline and route-level lazy loading for fast client rendering.',
      metric: '−60% API CALLS · −35% BUNDLE · WCAG 2.1 AA',
      stack: ['React', 'Context API', 'Axios', 'REST'],
      accent: T.amber, cubeLabel: 'AT', repoKey: null,
    },
    {
      filename: 'talent-eval-card.svg', id: 'c4', index: '04', title: 'Talent Evaluation Platform',
      tag: 'PRODUCTION · CANDORWORKS',
      desc1: 'Enterprise assessment interface backed by Python & PostgreSQL services.',
      desc2: 'Standardized 12+ reusable UI primitives and integrated 5+ REST APIs with 0 downtime.',
      metric: '12+ COMPONENTS · +40% DEV SPEED · +25% PAGE SPEED',
      stack: ['React', 'Python', 'PostgreSQL', 'WordPress'],
      accent: T.blue, cubeLabel: 'TE', repoKey: null,
    },
    {
      filename: 'evoting-card.svg', id: 'c5', index: '05', title: 'Iris E-Voting System',
      tag: 'SECURITY · BIOMETRICS',
      desc1: 'Biometric-secured voting platform with iris recognition and smart-card 2-step auth.',
      desc2: 'Tamper-proof ballot lifecycle protected by AES encryption.',
      metric: '100% DUPLICATE-VOTE ELIMINATION · AES',
      stack: ['Python', 'Django', 'SQLite', 'Biometrics', 'AES'],
      accent: T.violet, cubeLabel: 'EV', repoKey: 'Secure-e-voting-system-using-iris-recognization',
    },
    {
      filename: 'freshbites-card.svg', id: 'c6', index: '06', title: 'FreshBites',
      tag: 'E-COMMERCE · 3D WEB',
      desc1: 'Recipe discovery and ready-to-cook ingredient kit ordering with 3D previews.',
      desc2: 'Fast route transitions, lazy-loaded imagery, and optimized mobile checkout.',
      metric: '3D KIT PREVIEWS · OPTIMIZED MOBILE CHECKOUT',
      stack: ['React 18', 'TypeScript', 'Three.js', 'Tailwind v4'],
      accent: T.vermilion, cubeLabel: 'FB', repoKey: 'FreshBites_Foodrecipe',
    },
  ];

  const outputs = [
    ['hero.svg', buildHero()],
    ['about.svg', buildAbout()],
    ['numbers.svg', buildNumbers()],
    ['live.svg', buildLive(data)],
    ['skyline.svg', buildSkyline(data)],
    ['stack.svg', buildStack()],
    ['roadmap.svg', buildRoadmap()],
    ['contact.svg', buildContact()],
  ];

  for (const c of cards) {
    const repoStats = c.repoKey ? (data.repos[c.repoKey] || null) : null;
    outputs.push([c.filename, buildProjectCard({ ...c, repoStats, source: data.source })]);
  }

  for (const [name, content] of outputs) {
    const outPath = path.join(ASSETS_DIR, name);
    fs.writeFileSync(outPath, content.trim(), 'utf-8');
    const kb = (fs.statSync(outPath).size / 1024).toFixed(1);
    console.log(`✓ ${name.padEnd(24)} ${kb} KB`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
