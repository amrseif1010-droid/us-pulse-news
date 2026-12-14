import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { rewriteNewsWithGemini } from '@/lib/gemini-writer';
import { processNewsImage } from '@/lib/image-processor';

export const maxDuration = 60;

interface NewsCandidate {
  trendingTopic: string;
  title: string;
  snippet: string;
  imageUrl: string;
}

function makeSafeSlug(title: string, index: number): string {
  const base = (title || 'us-news')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 65);
  return `${base || 'us-news'}-${Date.now().toString(36)}-${index}`;
}

function getTopicFallbackImage(topic: string, index: number): string {
  const cleanKeywords = topic
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join(',');
  const tag = encodeURIComponent(cleanKeywords || 'news,usa');
  return `https://loremflickr.com/1200/675/${tag}?lock=${Date.now() % 1000 + index}`;
}

async function fetchUSTrendingTopics(): Promise<string[]> {
  try {
    const res = await fetch('https://trends.google.com/trending/rss?geo=US', {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (res.ok) {
      const xml = await res.text();
      const matches = [
        ...xml.matchAll(/<title><!\[CDATA\[(.*?)\]\]><\/title>|<title>(.*?)<\/title>/g),
      ];
      const topics = matches
        .map((m) => (m[1] || m[2] || '').trim())
        .filter(
          (t) =>
            t &&
            !t.toLowerCase().includes('daily search trends') &&
            !t.toLowerCase().includes('trending')
        );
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

async function fetchNewsForTopic(topic: string, index: number): Promise<NewsCandidate | null> {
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
    const titleMatch = itemXml.match(
      /<title><!\[CDATA\[([\s\S]*?)\]\]>|<title>([\s\S]*?)<\/title>/
    );
    const descMatch = itemXml.match(
      /<description><!\[CDATA\[([\s\S]*?)\]\]>|<description>([\s\S]*?)<\/description>/
    );
    const mediaMatch = itemXml.match(/url="(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i);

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

    const imageUrl = mediaMatch?.[1] || getTopicFallbackImage(topic, index);

    return {
      trendingTopic: topic,
      title: rawTitle,
      snippet: rawSnippet.slice(0, 800),
      imageUrl,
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
  const runImageProcessor = processNewsImage as (
    img: string
  ) => Promise<Buffer | null>;

  const trendingTopics = await fetchUSTrendingTopics();
  const publishedTitles: string[] = [];
  const errors: string[] = [];

  const queue: NewsCandidate[] = [];

  for (let idx = 0; idx < trendingTopics.length; idx++) {
    if (queue.length >= 3) break;
    const topic = trendingTopics[idx];

    const { data: existing } = await db
      .from('articles')
      .select('id')
      .ilike('title', `%${topic.slice(0, 35)}%`)
      .limit(1);

    if (existing && existing.length > 0) {
      continue;
    }

    const candidate = await fetchNewsForTopic(topic, idx);
    if (candidate) {
      queue.push(candidate);
    }
  }

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      const rewritten = await rewriteNewsWithGemini(
        item.title,
        item.snippet,
        item.trendingTopic
      );

      const safeTitle = (rewritten.title || item.title || item.trendingTopic || 'US Story').trim();
      const safeSlug =
        rewritten.slug && rewritten.slug.trim().length > 0
          ? `${rewritten.slug.trim()}-${i}`
          : makeSafeSlug(safeTitle, i);
      const safeSummary = rewritten.summary || item.snippet.slice(0, 220);
      const safeContent = rewritten.content || `<p>${item.snippet}</p>`;

      let processedImageUrl: string = item.imageUrl;
      try {
        const imgBuffer = await runImageProcessor(item.imageUrl);
        if (imgBuffer) {
          const fileName = `news-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}.jpg`;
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
        processedImageUrl = item.imageUrl;
      }

      const { error: insertError } = await db.from('articles').insert({
        title: safeTitle,
        slug: safeSlug,
        category: rewritten.category || 'US News',
        meta_description: rewritten.metaDescription || safeSummary.slice(0, 155),
        tags: rewritten.tags || [],
        summary: safeSummary,
        excerpt: safeSummary,
        content: safeContent,
        image_url: processedImageUrl,
      });

      if (insertError) {
        throw new Error(insertError.message);
      }

      publishedTitles.push(safeTitle);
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
