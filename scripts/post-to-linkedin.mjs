import fs from 'node:fs';
import path from 'node:path';

const RSS_URL = process.env.RSS_URL || 'https://clickminemedia.com/rss.xml';
const ACCESS_TOKEN = process.env.LINKEDIN_ACCESS_TOKEN;
const AUTHOR_URN = process.env.LINKEDIN_AUTHOR_URN; // e.g. urn:li:person:XXXX or urn:li:organization:XXXX
const MAX_POSTS_PER_RUN = Number(process.env.MAX_POSTS_PER_RUN || '1');
const STATE_FILE = path.resolve(process.cwd(), '.linkedin-posted.json');

function decodeXml(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXml(match[1].trim()) : '';
}

function parseRssItems(xml) {
  const items = [];
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    items.push({
      title: extractTag(block, 'title'),
      link: extractTag(block, 'link'),
      guid: extractTag(block, 'guid') || extractTag(block, 'link'),
      description: extractTag(block, 'description'),
      pubDate: extractTag(block, 'pubDate'),
    });
  }
  return items;
}

function loadPostedSet() {
  if (!fs.existsSync(STATE_FILE)) return new Set();
  try {
    const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return new Set(Array.isArray(data) ? data : []);
  } catch {
    return new Set();
  }
}

function savePostedSet(set) {
  fs.writeFileSync(STATE_FILE, JSON.stringify([...set], null, 2) + '\n', 'utf8');
}

async function postToLinkedIn(item) {
  const commentary = `${item.title}\n\n${item.description}\n\nRead more: ${item.link}`;

  const payload = {
    author: AUTHOR_URN,
    commentary,
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'MAIN_FEED',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    content: {
      article: {
        source: item.link,
        title: item.title,
        description: item.description,
      },
    },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  };

  const res = await fetch('https://api.linkedin.com/rest/posts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': '202601',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LinkedIn API error (${res.status}): ${body}`);
  }

  return res.headers.get('x-restli-id') || 'ok';
}

async function main() {
  if (!ACCESS_TOKEN || !AUTHOR_URN) {
    console.error('Missing LINKEDIN_ACCESS_TOKEN or LINKEDIN_AUTHOR_URN environment variables.');
    process.exit(1);
  }

  console.log(`Fetching RSS feed: ${RSS_URL}`);
  const res = await fetch(RSS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch RSS feed (${res.status})`);
  }

  const xml = await res.text();
  const items = parseRssItems(xml);
  const posted = loadPostedSet();

  const unposted = items.filter((item) => item.guid && !posted.has(item.guid));
  if (unposted.length === 0) {
    console.log('No new RSS items to post.');
    return;
  }

  const batch = unposted.slice(0, MAX_POSTS_PER_RUN);
  for (const item of batch) {
    console.log(`Posting to LinkedIn: ${item.title}`);
    const postId = await postToLinkedIn(item);
    console.log(`Published! LinkedIn Post ID: ${postId}`);
    posted.add(item.guid);
  }

  savePostedSet(posted);
  console.log(`Updated ${STATE_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
