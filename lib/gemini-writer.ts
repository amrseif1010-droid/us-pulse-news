import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

export interface GeneratedArticle {
  title: string;
  excerpt: string;
  category: string;
  why_it_matters: string;
  body_html: string;
}

export async function rewriteNewsWithGemini(rawArticle: {
  title: string;
  description: string;
  sourceName?: string;
}): Promise<GeneratedArticle> {
  const prompt = `
You are an experienced US news editor. Rewrite the following raw news item into an original, clear, engaging English article tailored for a US audience.

Raw Title: ${rawArticle.title}
Raw Summary: ${rawArticle.description}
Source: ${rawArticle.sourceName || 'News Wire'}

Return ONLY valid JSON (no markdown code fences) with these exact keys:
- "title": catchy, accurate US news headline (max 80 chars)
- "excerpt": concise 2-sentence summary (max 220 chars)
- "category": one of "Politics", "Business", "Tech", "Science", "Health", or "World"
- "why_it_matters": 1-2 clear sentences explaining why US readers should care
- "body_html": well-structured HTML paragraphs (<p>...</p> and occasional <h2>...</h2>) with 3 to 4 short paragraphs, neutral journalistic tone, no hype or clickbait
`;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: prompt,
  });

  const text = (response.text || '').trim();
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

  return JSON.parse(cleaned) as GeneratedArticle;
}