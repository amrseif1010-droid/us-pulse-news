import Link from 'next/link';
import { Suspense } from 'react';
import { supabaseAdmin } from '@/lib/supabase';

interface ArticleDetail {
  id: string;
  slug?: string | null;
  title: string;
  category?: string | null;
  meta_description?: string | null;
  summary?: string | null;
  excerpt?: string | null;
  content?: string | null;
  body?: string | null;
  image_url?: string | null;
  tags?: string[] | null;
  created_at?: string | null;
}

async function ArticleContent({
  paramsPromise,
}: {
  paramsPromise: Promise<{ slug: string }>;
}) {
  const { slug } = await paramsPromise;
  const decodedSlug = decodeURIComponent(slug || '').trim();
  const db = supabaseAdmin as any;

  let article: ArticleDetail | null = null;

  if (decodedSlug) {
    const { data: bySlug } = await db
      .from('articles')
      .select('*')
      .eq('slug', decodedSlug)
      .limit(1);

    if (Array.isArray(bySlug) && bySlug.length > 0) {
      article = bySlug[0];
    } else {
      const { data: byId } = await db
        .from('articles')
        .select('*')
        .eq('id', decodedSlug)
        .limit(1);

      if (Array.isArray(byId) && byId.length > 0) {
        article = byId[0];
      }
    }
  }

  if (!article) {
    return (
      <div dir="ltr" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
            <Link href="/" className="font-black text-lg text-slate-900">
              US Pulse News
            </Link>
            <Link href="/" className="text-sm font-semibold text-red-700">
              &larr; Back to Home
            </Link>
          </div>
        </header>
        <main className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-slate-900">Story Not Found</h1>
          <p className="text-sm text-slate-600">
            This story link may have expired or been updated. Explore the latest US stories on the homepage.
          </p>
          <Link
            href="/"
            className="inline-block rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Go to Latest Headlines
          </Link>
        </main>
      </div>
    );
  }

  const { data: relatedData } = await db
    .from('articles')
    .select('id, slug, title, category, image_url, created_at')
    .neq('id', article.id)
    .order('created_at', { ascending: false })
    .limit(3);

  const relatedArticles: ArticleDetail[] = Array.isArray(relatedData) ? relatedData : [];
  const rawHtml =
    article.content ||
    article.body ||
    (article.summary ? `<p>${article.summary}</p>` : '') ||
    (article.excerpt ? `<p>${article.excerpt}</p>` : '<p>Full report available shortly.</p>');

  const formattedHtml =
    rawHtml.includes('<p>') || rawHtml.includes('<h2>')
      ? rawHtml
      : rawHtml
          .split(/\n+/)
          .filter((line) => line.trim().length > 0)
          .map((line) => `<p>${line}</p>`)
          .join('\n');

  const tagsList = Array.isArray(article.tags) ? article.tags : [];

  return (
    <div dir="ltr" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white font-extrabold text-sm">
              UP
            </span>
            <span className="text-lg sm:text-xl font-black tracking-tight text-slate-900">
              US Pulse News
            </span>
          </Link>

          <Link
            href="/"
            className="text-xs sm:text-sm font-semibold text-slate-700 hover:text-red-700 transition"
          >
            &larr; Back to Headlines
          </Link>
        </div>
      </header>

      {/* Main Article */}
      <main className="max-w-4xl w-full mx-auto px-4 py-8 flex-1">
        <article className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-6 sm:p-10 space-y-6">
            {/* Category & Date */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-md bg-red-100 text-red-700 px-2.5 py-1 font-bold uppercase">
                {article.category || 'US News'}
              </span>
              <span className="text-slate-500">
                {article.created_at
                  ? new Date(article.created_at).toLocaleDateString('en-US', {
                      weekday: 'short',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : 'Published Today'}
              </span>
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-4xl font-black text-slate-900 leading-tight">
              {article.title}
            </h1>

            {/* Summary Lead */}
            {(article.summary || article.excerpt) && (
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed border-l-4 border-red-700 pl-4">
                {article.summary || article.excerpt}
              </p>
            )}

            {/* Featured Image */}
            {article.image_url && (
              <div className="rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                <img
                  src={article.image_url}
                  alt={article.title}
                  className="w-full max-h-[460px] object-cover"
                />
              </div>
            )}

            {/* Top In-Article Ad Slot */}
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-3 px-4 text-center text-xs text-slate-400">
              Sponsored Placement / In-Article Ad Slot
            </div>

            {/* Article Body */}
            <div
              className="space-y-4 text-slate-800 text-base sm:text-[17px] leading-8 [&_h2]:text-xl [&_h2]:sm:text-2xl [&_h2]:font-extrabold [&_h2]:text-slate-900 [&_h2]:pt-4 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-slate-900 [&_h3]:pt-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-2 [&_strong]:font-bold [&_strong]:text-slate-900"
              dangerouslySetInnerHTML={{ __html: formattedHtml }}
            />

            {/* Tags */}
            {tagsList.length > 0 && (
              <div className="pt-6 border-t border-slate-100 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase mr-1">Topics:</span>
                {tagsList.map((tag, i) => (
                  <Link
                    key={`${tag}-${i}`}
                    href={`/?q=${encodeURIComponent(tag)}`}
                    className="rounded-full bg-slate-100 hover:bg-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </article>

        {/* Related Stories */}
        {relatedArticles.length > 0 && (
          <section className="mt-10 space-y-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              More Trending US Stories
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {relatedArticles.map((rel) => {
                const href = `/article/${encodeURIComponent(rel.slug || rel.id)}`;
                return (
                  <Link
                    key={rel.id}
                    href={href}
                    className="bg-white rounded-xl border border-slate-200 overflow-hidden hover:shadow-md transition flex flex-col"
                  >
                    {rel.image_url && (
                      <div className="aspect-video bg-slate-100 overflow-hidden">
                        <img
                          src={rel.image_url}
                          alt={rel.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-4 space-y-1.5">
                      <span className="text-[11px] font-bold text-red-700 uppercase">
                        {rel.category || 'US News'}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                        {rel.title}
                      </h3>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-400 mt-12 py-6 px-4 text-center text-xs">
        <span className="font-bold text-white">US Pulse News</span> &copy; {new Date().getFullYear()}. All rights reserved.
      </footer>
    </div>
  );
}

export default function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 text-sm">
          Loading article...
        </div>
      }
    >
      <ArticleContent paramsPromise={params} />
    </Suspense>
  );
}
