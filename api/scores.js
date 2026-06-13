export const config = { runtime: 'edge' };

const NAME_MAP = {
  'Czech Republic': 'Czech Republic', 'Czechia': 'Czech Republic',
  'Korea Republic': 'South Korea', 'Republic of Korea': 'South Korea',
  'Türkiye': 'Turkey', 'Bosnia-Herzegovina': 'Bosnia & Herzegovina',
  "Côte d'Ivoire": 'Ivory Coast', 'Congo DR': 'DR Congo',
  'Curacao': 'Curaçao', 'USA': 'United States',
  'United States of America': 'United States',
};
function mapName(n) { return NAME_MAP[n] || n; }

const KNOWN_RESULTS = [
  { home:'Mexico', away:'South Africa', hg:2, ag:0, date:'2026-06-11', group:'Group A' },
  { home:'South Korea', away:'Czech Republic', hg:2, ag:1, date:'2026-06-11', group:'Group A' },
];

export default async function handler(req) {
  try {
    const res = await fetch(
      'https://raw.githubusercontent.com/openfootball/worldcup.json/master/2026/worldcup.json',
      { headers: { 'User-Agent': 'sweepstake-tracker/1.0' } }
    );
    if (!res.ok) throw new Error(`fetch failed ${res.status}`);
    const data = await res.json();
    const matches = data.matches || [];

    const results = [];
    const fixtures = [];

    for (const m of matches) {
      const home = mapName(m.team1 || '');
      const away = mapName(m.team2 || '');
      const group = m.group || null;
      const date = m.date || '';
      const time = m.time || '';
      const ground = m.ground || '';
      const score = m.score?.ft;

      if (!home || !away) continue;

      if (score && score.length === 2) {
        results.push({ home, away, hg: parseInt(score[0]), ag: parseInt(score[1]), date, group });
      } else {
        fixtures.push({ home, away, date, time, ground, group });
      }
    }

    // Merge known results as fallback
    for (const kr of KNOWN_RESULTS) {
      const key = [kr.home, kr.away].sort().join('|');
      if (!results.find(r => [r.home,r.away].sort().join('|') === key)) {
        results.push(kr);
      }
    }

    results.sort((a,b) => a.date.localeCompare(b.date));
    fixtures.sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

    return new Response(
      JSON.stringify({ results, fixtures, fetchedAt: new Date().toISOString() }),
      { status:200, headers:{ 'Content-Type':'application/json', 'Access-Control-Allow-Origin':'*', 'Cache-Control':'s-maxage=300,stale-while-revalidate=60' } }
    );
  } catch(err) {
    return new Response(
      JSON.stringify({ error: err.message, results: KNOWN_RESULTS, fixtures: [] }),
      { status:500, headers:{ 'Content-Type':'application/json', 'Access-Control-Allow-Origin':'*' } }
    );
  }
}
