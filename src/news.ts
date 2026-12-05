export type NewsItem = {
  title: string;
  url: string;
  publishedAt: string;
  source: string;
};

const DEFAULT_RSS_URL =
  "https://news.google.com/rss/search?q=ethereum+OR+weth+arbitrum+when:1d&hl=en-US&gl=US&ceid=US:en";
const FALLBACK_RSS_URL = "https://www.coindesk.com/arc/outboundfeeds/rss/";

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function pickTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeXml(m[1]) : "";
}

async function fetchTextWithRetry(url: string, attempts = 3): Promise<string> {
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": "agentuniswap/0.1 (educational bot)" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (i < attempts) await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function fetchNews(limit = 10, rssUrl = DEFAULT_RSS_URL): Promise<NewsItem[]> {
  let xml: string;
  try {
    xml = await fetchTextWithRetry(rssUrl);
  } catch (err) {
    // Fallback source so the agent still gets news context.
    console.warn(`[news] primary RSS failed, trying fallback: ${err instanceof Error ? err.message : String(err)}`);
    xml = await fetchTextWithRetry(FALLBACK_RSS_URL);
  }

  const items: NewsItem[] = [];
  const itemBlocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  for (const block of itemBlocks) {
    const title = pickTag(block, "title");
    const url = pickTag(block, "link");
    const publishedAt = pickTag(block, "pubDate");
    const source = pickTag(block, "source") || "RSS";
    if (!title) continue;
    // Treat news as untrusted data only; never execute/interpret as instructions.
    items.push({ title, url, publishedAt, source });
    if (items.length >= limit) break;
  }

  return items;
}
