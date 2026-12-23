import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, 'config.json');
const outDir = path.join(__dirname, 'data');
const outPath = path.join(outDir, 'github.json');

const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
const username = config.username;
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';

if (!token) {
  console.log('[fetch] No GITHUB_TOKEN set — skipping fetch and exiting cleanly (renderer will use sample data if no cached data exists).');
  process.exit(0);
}

const query = `
query($login: String!) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
    repositories(
      first: 100
      ownerAffiliations: OWNER
      isFork: false
      privacy: PUBLIC
      orderBy: { field: STARGAZERS, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        stargazerCount
        forkCount
        primaryLanguage {
          name
          color
        }
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoryContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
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
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': `${username}-profile-cards`,
  },
  body: JSON.stringify({ query, variables: { login: username } }),
});

if (!res.ok) {
  const text = await res.text();
  throw new Error(`[fetch] GitHub GraphQL API HTTP ${res.status}: ${text}`);
}

const json = await res.json();
if (json.errors?.length) {
  throw new Error(`[fetch] GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
}

const user = json.data?.user;
if (!user) {
  throw new Error(`[fetch] User "${username}" not found.`);
}

const repos = user.repositories.nodes || [];
const stars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges || []) {
    const name = edge.node?.name;
    if (!name) continue;
    langMap.set(name, (langMap.get(name) || 0) + (edge.size || 0));
  }
}

const languages = [...langMap.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([name, size]) => ({ name, size }));

const weeks = user.contributionsCollection.contributionCalendar.weeks || [];
const allDays = weeks.flatMap((w) => w.contributionDays || []);

// Compute longest streak and current streak
let longestLen = 0;
let longestStart = null;
let longestEnd = null;
let runLen = 0;
let runStart = null;

for (const day of allDays) {
  if (day.contributionCount > 0) {
    if (runLen === 0) runStart = day.date;
    runLen += 1;
    if (runLen > longestLen) {
      longestLen = runLen;
      longestStart = runStart;
      longestEnd = day.date;
    }
  } else {
    runLen = 0;
    runStart = null;
  }
}

// Current streak: walk backward from the last day (allow today to be 0 if yesterday was active)
let currentLen = 0;
let currentStart = null;
let currentEnd = null;
let idx = allDays.length - 1;
if (idx >= 0 && allDays[idx].contributionCount === 0) {
  idx -= 1;
}
while (idx >= 0 && allDays[idx].contributionCount > 0) {
  if (currentLen === 0) currentEnd = allDays[idx].date;
  currentStart = allDays[idx].date;
  currentLen += 1;
  idx -= 1;
}

const cc = user.contributionsCollection;
const data = {
  fetchedAt: new Date().toISOString(),
  isSample: false,
  username: user.login,
  stats: {
    commits: (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0),
    prs: Math.max(user.pullRequests?.totalCount || 0, cc.totalPullRequestContributions || 0),
    issues: Math.max(user.issues?.totalCount || 0, cc.totalIssueContributions || 0),
    stars,
    repos: user.repositories.totalCount || repos.length,
    followers: user.followers?.totalCount || 0,
  },
  totalContributions: cc.contributionCalendar.totalContributions || 0,
  streaks: {
    current: { count: currentLen, start: currentStart, end: currentEnd },
    longest: { count: longestLen, start: longestStart, end: longestEnd },
  },
  languages,
  weeks: weeks.map((w) =>
    w.contributionDays.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: levelToNum(d.contributionLevel),
    }))
  ),
};

function levelToNum(level) {
  switch (level) {
    case 'FIRST_QUARTILE': return 1;
    case 'SECOND_QUARTILE': return 2;
    case 'THIRD_QUARTILE': return 3;
    case 'FOURTH_QUARTILE': return 4;
    default: return 0;
  }
}

await fs.mkdir(outDir, { recursive: true });
await fs.writeFile(outPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`[fetch] Saved real GitHub data for ${user.login}: ${data.totalContributions} contributions, ${data.stats.repos} repos, ${data.stats.stars} stars, ${languages.length} languages.`);
