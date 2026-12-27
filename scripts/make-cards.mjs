// Draws the two profile cards (assets/stats.svg, assets/streak.svg) from GitHub's own contribution data.
// Needs GITHUB_TOKEN. Any failure stops the script before the existing images are touched.
import { writeFileSync } from 'node:fs';

const USER = 'Analyst-John-Mburu';
const TZ = 'Africa/Nairobi';

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  return body.data;
}

const { user } = await gql(
  `query($u:String!){user(login:$u){createdAt followers{totalCount}
    repositories(ownerAffiliations:OWNER,privacy:PUBLIC){totalCount}
    contributionsCollection{contributionYears}}}`, { u: USER });

const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const thisYear = Number(today.slice(0, 4));
const joined = user.createdAt.slice(0, 10);

const years = await Promise.all(user.contributionsCollection.contributionYears.map(y => gql(
  `query($u:String!,$f:DateTime!,$t:DateTime!){user(login:$u){contributionsCollection(from:$f,to:$t){
    contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
  { u: USER, f: `${y}-01-01T00:00:00Z`, t: `${y}-12-31T23:59:59Z` })));

const counts = new Map();
for (const y of years)
  for (const w of y.user.contributionsCollection.contributionCalendar.weeks)
    for (const d of w.contributionDays)
      if (d.date >= joined && d.date <= today) counts.set(d.date, d.contributionCount);

// Walk every calendar day, so a missing day counts as zero and breaks a streak.
const days = [];
for (let t = Date.parse(joined); t <= Date.parse(today); t += 86400000) {
  const date = new Date(t).toISOString().slice(0, 10);
  days.push({ date, n: counts.get(date) ?? 0 });
}

const sum = list => list.reduce((a, d) => a + d.n, 0);
let run = null, longest = { len: 0 }, current = { len: 0, start: today, end: today };
days.forEach((d, i) => {
  if (d.n > 0) {
    run = run ? { len: run.len + 1, start: run.start, end: d.date } : { len: 1, start: d.date, end: d.date };
    if (run.len > longest.len) longest = run;
  } else if (i < days.length - 1) run = null; // today with nothing yet does not end the streak
});
if (run) current = run;

const total = sum(days);
const num = n => n.toLocaleString('en-US');
const day = s => new Date(s).toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', ...(s.startsWith(String(thisYear)) ? {} : { year: 'numeric' }) });
const range = r => r.len === 0 ? day(r.end ?? today) : r.start === r.end ? day(r.start) : `${day(r.start)} - ${day(r.end)}`;

const PINK = '#fe428e', YELLOW = '#f8d847', TEAL = '#a9fef7', BG = '#141321';
const card = (label, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="195" viewBox="0 0 495 195" role="img" aria-label="${label}" font-family="'Segoe UI', Ubuntu, 'Helvetica Neue', Arial, sans-serif">
<rect x=".5" y=".5" width="494" height="194" rx="4.5" fill="${BG}" stroke="#e4e2e2" stroke-opacity=".3"/>
${body}
</svg>
`;
const text = (x, y, size, fill, s, extra = 'text-anchor="middle"') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" ${extra}>${s}</text>`;

const rows = [
  ['Total contributions', num(total)],
  [`Contributions in ${thisYear}`, num(sum(days.filter(d => d.date.startsWith(String(thisYear)))))],
  ['Contributions in the last 30 days', num(sum(days.slice(-30)))],
  ['Days with contributions', num(days.filter(d => d.n > 0).length)],
  ['Public repositories', num(user.repositories.totalCount)],
];
const stats = card('GitHub stats', [
  text(25, 36, 18, PINK, "John Mburu's GitHub Stats", 'font-weight="600"'),
  ...rows.flatMap(([k, v], i) => [
    text(25, 68 + i * 25, 14, TEAL, k, ''),
    text(470, 68 + i * 25, 14, YELLOW, v, 'font-weight="700" text-anchor="end"')]),
].join('\n'));

const streak = card('GitHub streak', [
  '<path d="M165 28V170M330 28V170" stroke="#e4e2e2" stroke-opacity=".6"/>',
  text(82.5, 80, 28, PINK, num(total), 'font-weight="700" text-anchor="middle"'),
  text(82.5, 115, 14, PINK, 'Total Contributions'),
  text(82.5, 145, 12, TEAL, `${day(joined)} - Present`),
  `<circle cx="247.5" cy="71" r="40" fill="none" stroke="${PINK}" stroke-width="5"/>`,
  text(247.5, 81, 28, YELLOW, num(current.len), 'font-weight="700" text-anchor="middle"'),
  text(247.5, 140, 14, YELLOW, 'Current Streak', 'font-weight="700" text-anchor="middle"'),
  text(247.5, 163, 12, TEAL, range(current)),
  text(412.5, 80, 28, PINK, num(longest.len), 'font-weight="700" text-anchor="middle"'),
  text(412.5, 115, 14, PINK, 'Longest Streak'),
  text(412.5, 145, 12, TEAL, range(longest)),
].join('\n'));

writeFileSync(new URL('../assets/stats.svg', import.meta.url), stats);
writeFileSync(new URL('../assets/streak.svg', import.meta.url), streak);
console.log({ today, total, current, longest, rows, lastDays: days.slice(-6) });
