// api/scores.js — Vercel Edge Function
// Fetches WC2026 results from multiple sources with fallback chain:
// 1. BBC Sport (HTML scrape) — updated in real time
// 2. openfootball GitHub JSON — updated daily
// 3. Hardcoded known results — always available as last resort

export const config = { runtime: 'edge' };

const NAME_MAP = {
  'Czech Republic': 'Czech Republic',
  'Czechia': 'Czech Republic',
  'Korea Republic': 'South Korea',
  'Republic of Korea': 'South Korea',
  'Türkiye': 'Turkey',
  'Bosnia-Herzegovina': 'Bosnia & Herzegovina',
  "Côte d'Ivoire": 'Ivory Coast',
  'Congo DR': 'DR Congo',
  'Curacao': 'Curaçao',
  'USA': 'United States',
  'United States of America': 'United States',
};

function mapName(n) {
  return NAME_MAP[n] || n;
}

// Always-available hardcoded results as final fallback
const KNOWN_RESULTS = [
  { home: 'Mexico',      away: 'South Africa',  hg: 2, ag: 0, date: '2026-06-11' },
  { home: 'South Korea', away: 'Czech Republic', hg: 2, ag: 1, date: '2026-06-11' },
];

// Source 1: BBC Sport scores page (HTML)
async function fetchFromBBC() {
  const res = await fetch('https://www.bbc.co.uk/sport/football/scores-fixtures/2026-06', {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; sweepstake-bot/1.0)',
      'Accept': 'text/html',
    }
  });
  if (!res.ok) throw new Error(`BBC ${res.status}`);
  const html = await res.text();

  const results = [];
  // BBC uses JSON-LD script tags with match data
  const jsonLdMatches = html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g);
  for (const m of jsonLdMatches) {
    try {
      const obj = JSON.parse(m[1]);
      if (obj['@type'] !== 'SportsEvent') continue;
      if (obj.eventStatus !== 'https://schema.org/EventScheduled') {
        // Has a result
        const home = mapName(obj.homeTeam?.name || '');
        const away = mapName(obj.awayTeam?.name || '');
        const score = obj.result?.resultDescription || '';
        const goals = score.match(/(\d+)\D+(\d+)/);
        if (home && away && goals) {
          results.push({
            home, away,
            hg: parseInt(goals[1]), ag: parseInt(goals[2]),
            date: (obj.startDate || '').substring(0, 10)
          });
        }
      }
    } catch {}
  }

  // Also try regex on the page content for scores like "2 - 0"
  // BBC renders: <span class="sp-c-fixture__number">2</span>
  const fixtureBlocks = html.matchAll(/sp-c-fixture__team-name[^>]*>\s*<span[^>]*>([^<]+)<\/span>[\s\S]{0,500}?sp-c-fixture__number[^>]*>(\d+)<\/span>[\s\S]{0,200}?sp-c-fixture__number[^>]*>(\d+)<\/span>[\s\S]{0,200}?sp-c-fixture__team-name[^>]*>\s*<span[^>]*>([^<]+)<\/span>/g);
  for (const m of fixtureBlocks) {
    const home = mapName(m[1].trim());
    const away = mapName(m[4].trim());
    const hg = parseInt(m[2]);
    const ag = parseInt(m[3]);
    if (home && away && !isNaN(hg) && !isNaN(ag)) {
      const key = [home, away].sort().join('|');
      if (!results.find(r => [r.home, r.away].sort().join('|') === key)) {
        results.push({ home, away, hg, ag, date: '' });
      }
    }
  }

  return results;
}

// Source 2: openfootball GitHub
async function fetchFromOpenFootball() {
  const res = await fetch(
    'https://raw.githubusercontent.com/openfootball/worldcup.json/master/2026/worldcup.json',
    { headers: { 'User-Agent': 'sweepstake-tracker/1.0' } }
  );
  if (!res.ok) throw new Error(`openfootball ${res.status}`);
  const data = await res.json();
  const results = [];
  for (const m of (data.matches || [])) {
    const score = m.score?.ft;
    if (!score || score.length < 2) continue;
    const home = mapName(m.team1 || '');
    const away = mapName(m.team2 || '');
    const hg = parseInt(score[0]);
    const ag = parseInt(score[1]);
    if (home && away && !isNaN(hg) && !isNaN(ag)) {
      results.push({ home, away, hg, ag, date: m.date || '' });
    }
  }
  return results;
}

// Merge results, deduplicate by team pair
function mergeResults(...arrays) {
  const map = new Map();
  for (const arr of arrays) {
    for (const r of arr) {
      const key = [r.home, r.away].sort().join('|');
      if (!map.has(key)) map.set(key, r); // first seen wins
    }
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export default async function handler(req) {
  const sources = [];
  let sourceUsed = 'hardcoded';

  // Try BBC first
  try {
    const bbcResults = await fetchFromBBC();
    if (bbcResults.length > 0) {
      sources.push(...bbcResults);
      sourceUsed = 'bbc';
    }
  } catch (e) {}

  // Try openfootball
  try {
    const ofResults = await fetchFromOpenFootball();
    if (ofResults.length > 0) {
      sources.push(...ofResults);
      if (sourceUsed === 'hardcoded') sourceUsed = 'openfootball';
      else sourceUsed += '+openfootball';
    }
  } catch (e) {}

  // Always include hardcoded as safety net
  sources.push(...KNOWN_RESULTS);

  const results = mergeResults(sources);

  return new Response(
    JSON.stringify({ results, fetchedAt: new Date().toISOString(), source: sourceUsed }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 's-maxage=300, stale-while-revalidate=60',
      }
    }
  );
}
