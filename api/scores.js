// api/scores.js — Vercel Edge Function
// Pulls live WC2026 results from openfootball's public GitHub JSON
// Updated ~daily by the openfootball community, no API key needed

export const config = { runtime: 'edge' };

const NAME_MAP = {
  'Czech Republic': 'Czech Republic',
  'Czechia': 'Czech Republic',
  'Korea Republic': 'South Korea',
  'South Korea': 'South Korea',
  'Türkiye': 'Turkey',
  'Turkey': 'Turkey',
  'USA': 'United States',
  'United States': 'United States',
  'Bosnia-Herzegovina': 'Bosnia & Herzegovina',
  'Bosnia & Herzegovina': 'Bosnia & Herzegovina',
  "Côte d'Ivoire": 'Ivory Coast',
  'Ivory Coast': 'Ivory Coast',
  'Congo DR': 'DR Congo',
  'DR Congo': 'DR Congo',
  'Curacao': 'Curaçao',
  'Curaçao': 'Curaçao',
};

function mapName(n) { return NAME_MAP[n] || n; }

export default async function handler(req) {
  try {
    const url = 'https://raw.githubusercontent.com/openfootball/worldcup.json/master/2026/worldcup.json';
    const res = await fetch(url, { headers: { 'User-Agent': 'sweepstake-tracker/1.0' } });
    if (!res.ok) throw new Error(`GitHub fetch failed: ${res.status}`);

    const data = await res.json();
    const matches = data.matches || [];

    const results = [];
    for (const m of matches) {
      const score = m.score?.ft;
      // Only include matches with a full-time score
      if (!score || score.length < 2) continue;
      const home = mapName(m.team1 || '');
      const away = mapName(m.team2 || '');
      const hg = parseInt(score[0], 10);
      const ag = parseInt(score[1], 10);
      if (!home || !away || isNaN(hg) || isNaN(ag)) continue;
      results.push({ home, away, hg, ag, date: m.date || '' });
    }

    return new Response(
      JSON.stringify({ results, fetchedAt: new Date().toISOString(), source: 'openfootball' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 's-maxage=300, stale-while-revalidate=60',
        }
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message, results: [] }),
      { status: 500, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
    );
  }
}
