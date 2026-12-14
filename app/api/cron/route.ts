import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { rewriteNewsWithGemini } from '@/lib/gemini-writer';
import { processNewsImage } from '@/lib/image-processor';

export const maxDuration = 60;

interface NewsCandidate {
  trendingTopic: string;
  title: string;
  snippet: string;
  imageUrl?: string;
}

async function fetchUSTrendingTopics(): Promise<string[]> {
  try {
    const res = await fetch(
      'https://trends.google.com/trending/rss?geo=US',
      {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        cache: 'no-store',
      }
    );
    if (res.ok) {
      const xml = await res.text();
      const matches = [...xml.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>(.*?)<\/title>/g)];
      const topics = matches
        .map((m) => (m[1] || m[2] || '').trim())
        .filter((t) => t && !t.toLowerCase().includes('daily search trends') && !t.toLowerCase().includes('trending'));
      if (topics.length > 0) {
        return [...new Set(topics)].slice(0, 8);
      }
    }
  } catch {
    // Fallback topics
  }

  return [
    'US economy Federal Reserve',
    'Artificial intelligence tech news',
    'NFL NBA MLB sports news',
    'US politics policy update',
    'Hollywood entertainment news',
  ];
}

async function fetchNewsForTopic(topic: string): Promise<NewsCandidate | null> {
  try {
    const query = encodeURIComponent(`${topic} US news`);
    const rssUrl = `https://news.google.com/rss/search?q=${query}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(rssUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });

    if (!res.ok) return null;
    const xml = await res.text();

    const itemMatch = xml.match(/<item>([\s\S]*?)<\/item>/);
    if (!itemMatch) return null;

    const itemXml = itemMatch[1];
    const titleMatch = itemXml.match(/<title><!\[CDATA\[([\s\S]*?)\]\]>|<title>([\s\S]*?)<\/title>/);
    const descMatch = itemXml.match(/<description><!\[CDATA\[([\s\S]*?)\]\]>|<description>([\s\S]*?)<\/description>/);

    const rawTitle = (titleMatch?.[1] || titleMatch?.[2] || topic)
      .replace(/\s+-\s+[^-]+$/, '')
      .trim();

    const rawSnippet = (descMatch?.[1] || descMatch?.[2] || topic)
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

    return {
      trendingTopic: topic,
      title: rawTitle,
      snippet: rawSnippet.slice(0, 800),
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get('secret');
  const authHeader = req.headers.get('authorization');
  const expectedSecret = process.env.CRON_SECRET;

  const isAuthorized =
    Boolean(expectedSecret) &&
    (secret === expectedSecret || authHeader === `Bearer ${expectedSecret}`);

  if (!isAuthorized) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const db = supabaseAdmin as any;
  const trendingTopics = await fetchUSTrendingTopics();
  const publishedTitles: string[] = [];
  const errors: string[] = [];

  const queue: NewsCandidate[] = [];

  for (const topic of trendingTopics) {
    if (queue.length >= 3) break;

    const { data: existing } = await db
      .from('articles')
      .select('id')
      .ilike('title', `%${topic.slice(0, 35)}%`)
      .limit(1);

    if (existing && existing.length > 0) {
      continue;
    }

    const candidate = await fetchNewsForTopic(topic);
    if (candidate) {
      queue.push(candidate);
    }
  }

  for (const item of queue) {
    try {
      const rewritten = await rewriteNewsWithGemini(
        item.title,
        item.snippet,
        item.trendingTopic
      );

      let processedImageUrl: string | null = item.imageUrl || null;
      if (item.imageUrl) {
        try {
          const imgBuffer = await processNewsImage(item.imageUrl);
          if (imgBuffer) {
            const fileName = `news-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
            const { error: uploadErr } = await db.storage
              .from('news-images')
              .upload(fileName, imgBuffer, {
                contentType: 'image/jpeg',
                upsert: true,
              });

            if (!uploadErr) {
              const { data: pubData } = db.storage
                .from('news-images')
                .getPublicUrl(fileName);
              if (pubData?.publicUrl) {
                processedImageUrl = pubData.publicUrl;
              }
            }
          }
        } catch {
          processedImageUrl = item.imageUrl || null;
        }
      }

      const { error: insertError } = await db.from('articles').insert({
        title: rewritten.title,
        slug: rewritten.slug,
        category: rewritten.category,
        meta_description: rewritten.metaDescription,
        tags: rewritten.tags,
        summary: rewritten.summary,
        content: rewritten.content,
        image_url: processedImageUrl,
      });

      if (insertError) {
        const { error: fallbackError } = await db.from('articles').insert({
          title: rewritten.title,
          summary: rewritten.summary,
          content: rewritten.content,
          image_url: processedImageUrl,
        });

        if (fallbackError) {
          throw new Error(fallbackError.message);
        }
      }

      publishedTitles.push(rewritten.title);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(message);
    }
  }

  return NextResponse.json({
    ok: true,
    trendingTopicsUsed: trendingTopics.slice(0, 5),
    queued: queue.length,
    published: publishedTitles.length,
    publishedTitles,
    errors,
  });
}
