export interface RewrittenArticle {
  title: string;
  slug: string;
  category: string;
  metaDescription: string;
  tags: string[];
  summary: string;
  content: string;
}

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 75);
  return `${base || 'us-news'}-${Date.now().toString(36)}`;
}

function detectCategory(topic: string, title: string, snippet: string): string {
  const hay = `${topic} ${title} ${snippet}`.toLowerCase();
  if (/(ai|tech|apple|google|microsoft|nvidia|chip|software|cyber|space|nasa)/.test(hay)) {
    return 'Tech';
  }
  if (/(nfl|nba|mlb|nhl|sport|game|playoff|football|basketball|baseball|soccer|coach)/.test(hay)) {
    return 'Sports';
  }
  if (/(stock|market|fed|federal reserve|economy|inflation|business|company|earnings|bank|dollar)/.test(hay)) {
    return 'Business';
  }
  if (/(congress|senate|white house|president|election|policy|law|court|gop|democrat|politics)/.test(hay)) {
    return 'Politics';
  }
  if (/(movie|film|tv|actor|actress|music|grammy|oscar|hollywood|celebrity|show|netflix)/.test(hay)) {
    return 'Entertainment';
  }
  return 'US News';
}

function buildStructuredFallback(
  rawTitle: string,
  rawSnippet: string,
  trendingTopic: string
): RewrittenArticle {
  const cleanTitle = (rawTitle || trendingTopic || 'US Trending Story').trim();
  const cleanSnippet =
    (rawSnippet || '').trim() ||
    `${cleanTitle} is drawing widespread attention across the United States as readers and analysts follow the latest developments.`;

  const category = detectCategory(trendingTopic, cleanTitle, cleanSnippet);
  const summary =
    cleanSnippet.length > 220 ? `${cleanSnippet.slice(0, 217).trim()}...` : cleanSnippet;
  const metaDescription = summary.slice(0, 155);

  const keywordTokens = `${trendingTopic} ${cleanTitle}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const tags = [...new Set([category, trendingTopic.trim(), ...keywordTokens])]
    .filter(Boolean)
    .slice(0, 6);

  const content = [
    `<p>${cleanSnippet}</p>`,
    `<h2>Why ${trendingTopic} Is Trending Across the U.S.</h2>`,
    `<p>Coverage around <strong>${cleanTitle}</strong> has accelerated rapidly as new details emerge. Observers, industry participants, and everyday readers across the United States are tracking how this story shapes broader conversations in ${category.toLowerCase()}.</p>`,
    `<h3>Key Takeaways So Far</h3>`,
    `<ul>`,
    `<li><strong>Core Update:</strong> ${summary}</li>`,
    `<li><strong>Public Focus:</strong> Heightened search and social interest around ${trendingTopic}.</li>`,
    `<li><strong>What to Watch:</strong> Official statements, follow-up reports, and market or community reactions in the coming hours.</li>`,
    `</ul>`,
    `<h2>Broader Context and Impact</h2>`,
    `<p>Fast-moving stories like this often highlight shifting priorities nationwide. As additional verified information becomes available, this report will reflect the latest context surrounding ${cleanTitle}.</p>`,
  ].join('\n');

  return {
    title: cleanTitle,
    slug: slugify(cleanTitle),
    category,
    metaDescription,
    tags,
    summary,
    content,
  };
}

export async function rewriteNewsWithGemini(
  rawTitle: string,
  rawSnippet: string,
  trendingTopic: string
): Promise<RewrittenArticle> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (apiKey && apiKey.startsWith('AIza')) {
    try {
      const prompt = `You are a senior US news editor. Rewrite the following news item into original, objective, SEO-friendly US journalism in English.
Return ONLY valid JSON with keys:
- title (string, compelling headline)
- category (one of: "US News", "Tech", "Sports", "Business", "Politics", "Entertainment")
- metaDescription (string, max 155 chars)
- tags (array of 4-6 short strings)
- summary (string, 2-3 sentences)
- content (string, clean HTML with <h2>, <h3>, <p>, and <ul><li> tags, ~350-500 words)

Topic: ${trendingTopic}
Headline: ${rawTitle}
Details: ${rawSnippet}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.6 },
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed?.title && parsed?.content) {
            return {
              title: String(parsed.title).trim(),
              slug: slugify(String(parsed.title)),
              category: String(parsed.category || detectCategory(trendingTopic, rawTitle, rawSnippet)),
              metaDescription: String(parsed.metaDescription || parsed.summary || rawSnippet).slice(0, 155),
              tags: Array.isArray(parsed.tags) && parsed.tags.length > 0
                ? parsed.tags.map((t: unknown) => String(t)).slice(0, 6)
                : detectCategory(trendingTopic, rawTitle, rawSnippet).split(','),
              summary: String(parsed.summary || rawSnippet).trim(),
              content: String(parsed.content).trim(),
            };
          }
        }
      }
    } catch {
      // Fall through to structured fallback
    }
  }

  return buildStructuredFallback(rawTitle, rawSnippet, trendingTopic);
}
