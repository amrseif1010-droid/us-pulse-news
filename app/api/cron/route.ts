import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { rewriteNewsWithGemini } from '@/lib/gemini-writer';
import { processNewsImage } from '@/lib/image-processor';

function toSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) +
    '-' +
    Date.now().toString(36)
  );
}

function extractTag(xml: string, tag: string): string {
  const escaped = tag.replace(':', '\\:');
  const match = xml.match(
    new RegExp(
      `<${escaped}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${escaped}>`,
      'i'
    )
  );
  return match ? match[1].trim() : '';
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

interface TrendItem {
  topic: string;
  pictureUrl: string | null;
}

async function getUsTrendingTopics(): Promise<TrendItem[]> {
  try {
    const res = await fetch('https://trends.google.com/trending/rss?geo=US', {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

    return items
      .map((item) => {
        const topic = decodeHtml(extractTag(item, 'title'));
        const pic = extractTag(item, 'ht:picture');
        return {
          topic,
          pictureUrl: pic && pic.startsWith('http') ? pic : null,
        };
      })
      .filter((t) => Boolean(t.topic))
      .slice(0, 5);
  } catch {
    return [];
  }
}

async function fetchGoogleNewsForQuery(
  query: string,
  fallbackImage: string | null
) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
    query
  )}&hl=en-US&gl=US&ceid=US:en`;

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) return [];

  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  return items.slice(0, 2).map((item) => {
    const rawTitle = decodeHtml(extractTag(item, 'title'));
    const link = extractTag(item, 'link');
    const rawDesc = extractTag(item, 'description');
    const cleanDesc = decodeHtml(rawDesc);
    const sourceName =
      decodeHtml(extractTag(item, 'source')) || 'Google News';

    const imgMatch = rawDesc.match(/<img[^>]+src=["']([^"']+)["']/i);
    const imageUrl =
      imgMatch && imgMatch[1].startsWith('http')
        ? imgMatch[1]
        : fallbackImage;

    const lastDash = rawTitle.lastIndexOf(' - ');
    const title = lastDash > 0 ? rawTitle.slice(0, lastDash).trim() : rawTitle;

    return {
      title,
      description: cleanDesc || title,
      link,
      imageUrl,
      sourceName,
    };
  });
}

export async function GET(req: NextRequest) {
  try {
    const secretParam = req.nextUrl.searchParams.get('secret');
    const expectedSecret = process.env.CRON_SECRET;

    if (expectedSecret && secretParam !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const trends = await getUsTrendingTopics();
    const candidates = (
      await Promise.all(
        trends.slice(0, 3).map((t) =>
          fetchGoogleNewsForQuery(t.topic, t.pictureUrl)
        )
      )
    ).flat();

    let publishedCount = 0;
    const errors: string[] = [];

    for (const item of candidates) {
      if (publishedCount >= 3) break;
      if (!item.title || !item.link || !item.imageUrl) continue;

      const { data: existing } = await supabaseAdmin
        .from('articles')
        .select('id')
        .eq('source_url', item.link)
        .maybeSingle();

      if (existing) continue;

      let processedBuffer: Buffer;
      try {
        processedBuffer = await processNewsImage(item.imageUrl);
      } catch (e) {
        errors.push(`Image error: ${e instanceof Error ? e.message : 'unknown'}`);
        continue;
      }

      let rewritten;
      try {
        rewritten = await rewriteNewsWithGemini({
          title: item.title,
          description: item.description,
          sourceName: item.sourceName,
        });
      } catch (e) {
        errors.push(`Gemini error: ${e instanceof Error ? e.message : 'unknown'}`);
        continue;
      }

      const fileName = `article-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.jpg`;

      const { error: uploadError } = await supabaseAdmin.storage
        .from('news-images')
        .upload(fileName, processedBuffer, {
          contentType: 'image/jpeg',
          upsert: false,
        });

      if (uploadError) {
        errors.push(`Upload error: ${uploadError.message}`);
        continue;
      }

      const { data: publicUrlData } = supabaseAdmin.storage
        .from('news-images')
        .getPublicUrl(fileName);

      const { error: insertError } = await supabaseAdmin.from('articles').insert({
        title: rewritten.title,
        slug: toSlug(rewritten.title),
        excerpt: rewritten.excerpt,
        category: rewritten.category,
        why_it_matters: rewritten.why_it_matters,
        body_html: rewritten.body_html,
        image_url: publicUrlData.publicUrl,
        source_url: item.link,
        source_name: item.sourceName,
      });

      if (insertError) {
        errors.push(`DB insert error: ${insertError.message}`);
      } else {
        publishedCount += 1;
      }
    }

    return NextResponse.json({
      ok: true,
      trendingTopicsUsed: trends.map((t) => t.topic),
      published: publishedCount,
      errors: errors.slice(0, 3),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}