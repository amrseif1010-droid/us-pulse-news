export interface WrittenArticle {
  title: string;
  slug: string;
  metaDescription: string;
  category: 'Tech' | 'Sports' | 'Business' | 'Politics' | 'Entertainment' | 'US News';
  tags: string[];
  summary: string;
  content: string;
}

const GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash',
];

function createSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  const randomSuffix = Math.random().toString(36).substring(2, 7);
  return `${base || 'us-news'}-${randomSuffix}`;
}

async function callGeminiWithFallback(prompt: string, apiKey: string): Promise<string> {
  let lastError = 'Unknown Gemini error';

  for (const model of GEMINI_MODELS) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.75,
              topP: 0.9,
              responseMimeType: 'application/json',
            },
          }),
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        lastError = `Model ${model} error (${response.status}): ${errText}`;
        if (response.status === 503 || response.status === 429) {
          continue;
        }
        throw new Error(lastError);
      }

      const data = await response.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;
    } catch (err: any) {
      lastError = err?.message || String(err);
    }
  }

  throw new Error(lastError);
}

export async function rewriteNewsWithGemini(
  rawTitle: string,
  rawSnippet: string,
  trendingTopic: string
): Promise<WrittenArticle> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing');
  }

  const prompt = `
You are a senior American digital journalist writing for "US Pulse News".
Your task is to write a completely original, engaging, human-sounding news article based on the trending topic and source notes below.

Trending Search Topic in the US: "${trendingTopic}"
Source Headline: "${rawTitle}"
Source Context: "${rawSnippet}"

Strict Editorial & SEO Guidelines:
1. Human Editorial Voice: Write with natural journalistic flow, varied sentence lengths, active voice, and authentic US newsroom tone. Avoid robotic transitions, clichés (such as "In conclusion", "It is worth noting", "In today's fast-paced world", "delve into"), and copied phrasing.
2. SEO Title (H1): Write a compelling, accurate, high-CTR headline (55-70 characters).
3. Meta Description: Write a crisp 145-160 character SEO meta description summarizing the story and naturally including the trending topic.
4. Structure with HTML Subheadings: Format the "content" field using clean semantic HTML tags only (<p>, <h2>, <h3>, <ul>, <li>, <strong>). Include at least two descriptive <h2> subheadings and one <h3> subheading where helpful. Aim for 350-500 words of informative, reader-first coverage.
5. Auto-Categorization: Choose the single best category from this exact list: "Tech", "Sports", "Business", "Politics", "Entertainment", "US News".
6. Tags: Provide 4 to 6 relevant SEO keyword tags.

Return ONLY a valid JSON object matching this exact structure:
{
  "title": "Compelling SEO H1 Headline",
  "metaDescription": "145-160 character meta description",
  "category": "Tech",
  "tags": ["tag1", "tag2", "tag3", "tag4"],
  "summary": "2-sentence engaging lead summary for article cards",
  "content": "<p>Opening paragraph...</p><h2>Subheading 1</h2><p>Details...</p><h3>Key Takeaway</h3><p>More context...</p>"
}
`;

  const rawJsonText = await callGeminiWithFallback(prompt, apiKey);
  const cleanedJson = rawJsonText.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(cleanedJson);

  const validCategories = ['Tech', 'Sports', 'Business', 'Politics', 'Entertainment', 'US News'] as const;
  const category = validCategories.includes(parsed.category) ? parsed.category : 'US News';

  return {
    title: parsed.title || rawTitle,
    slug: createSlug(parsed.title || rawTitle),
    metaDescription: parsed.metaDescription || parsed.summary || rawSnippet.slice(0, 155),
    category,
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 6) : [trendingTopic],
    summary: parsed.summary || parsed.metaDescription || rawSnippet.slice(0, 180),
    content: parsed.content || `<p>${rawSnippet}</p>`,
  };
}
