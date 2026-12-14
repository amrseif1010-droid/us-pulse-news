import Link from 'next/link';
import { Suspense } from 'react';
import { supabaseAdmin } from '@/lib/supabase';

interface ArticleRow {
  id: string;
  slug?: string | null;
  title: string;
  category?: string | null;
  meta_description?: string | null;
  summary?: string | null;
  image_url?: string | null;
  created_at?: string | null;
}

const CATEGORIES = ['All', 'US News', 'Tech', 'Sports', 'Business', 'Politics', 'Entertainment'];

function getArticleHref(article: ArticleRow): string {
  const identifier = article.slug && article.slug.trim().length > 0 ? article.slug : article.id;
  return `/article/${encodeURIComponent(identifier)}`;
}

async function NewsFeed({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ category?: string; q?: string }>;
}) {
  const resolvedParams = await searchParamsPromise;
  const selectedCategory = resolvedParams?.category || 'All';
  const queryText = (resolvedParams?.q || '').trim().toLowerCase();

  const db = supabaseAdmin as any;
  const { data, error } = await db
    .from('articles')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30);

  const allArticles: ArticleRow[] = Array.isArray(data) ? data : [];

  const filteredArticles = allArticles.filter((item) => {
    const itemCategory = (item.category || 'US News').toLowerCase();
    const matchesCategory =
      selectedCategory === 'All' || itemCategory === selectedCategory.toLowerCase();

    const matchesQuery =
      !queryText ||
      (item.title || '').toLowerCase().includes(queryText) ||
      (item.summary || '').toLowerCase().includes(queryText) ||
      (item.meta_description || '').toLowerCase().includes(queryText);

    return matchesCategory && matchesQuery;
  });

  const featuredArticle = filteredArticles[0] || null;
  const restArticles = featuredArticle ? filteredArticles.slice(1) : [];

  return (
    <div dir="ltr" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Breaking / Live Ticker */}
      <div className="bg-red-700 text-white text-xs sm:text-sm py-2 px-4">
        <div className="max-w-6xl mx-auto flex items-center gap-3 overflow-x-auto whitespace-nowrap">
          <span className="bg-white text-red-700 font-bold px-2 py-0.5 rounded uppercase tracking-wider text-[11px]">
            24/7 US Pulse
          </span>
          <span className="font-medium">
            {allArticles[0]?.title
              ? `Latest Headline: ${allArticles[0].title}`
              : 'Live US trending stories updated automatically every 30 minutes.'}
          </span>
        </div>
      </div>

      {/* Header & Navigation */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white font-extrabold text-base">
              UP
            </span>
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 leading-none">
                US Pulse News
              </h1>
              <p className="text-xs text-slate-500 mt-1">
                Real-Time US Trends, Analysis &amp; Breaking Coverage
              </p>
            </div>
          </Link>

          <form action="/" method="GET" className="flex items-center gap-2 w-full sm:w-auto">
            {selectedCategory !== 'All' && (
              <input type="hidden" name="category" value={selectedCategory} />
            )}
            <input
              type="search"
              name="q"
              defaultValue={resolvedParams?.q || ''}
              placeholder="Search US news..."
              className="w-full sm:w-60 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-slate-800 transition"
            >
              Search
            </button>
          </form>
        </div>

        {/* Category Tabs */}
        <nav className="border-t border-slate-100 bg-white">
          <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center gap-2 overflow-x-auto">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory.toLowerCase() === cat.toLowerCase();
              const href = cat === 'All' ? '/' : `/?category=${encodeURIComponent(cat)}`;
              return (
                <Link
                  key={cat}
                  href={href}
                  className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl w-full mx-auto px-4 py-6 flex-1 space-y-8">
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Unable to load articles right now. Please refresh the page.
          </div>
        )}

        {/* Top Ad Slot Placeholder */}
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/80 py-3 px-4 text-center text-xs text-slate-400">
          Sponsored Placement / Ad Slot (728x90 Responsive)
        </div>

        {!featuredArticle ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center space-y-3">
            <h2 className="text-lg font-bold text-slate-800">No matching stories found</h2>
            <p className="text-sm text-slate-500">
              Try switching categories or clearing your search query.
            </p>
            <Link
              href="/"
              className="inline-block mt-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              View All Stories
            </Link>
          </div>
        ) : (
          <>
            {/* Featured Lead Story */}
            <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs grid grid-cols-1 lg:grid-cols-12">
              <Link
                href={getArticleHref(featuredArticle)}
                className="lg:col-span-7 block bg-slate-100 overflow-hidden min-h-60 sm:min-h-80"
              >
                {featuredArticle.image_url ? (
                  <img
                    src={featuredArticle.image_url}
                    alt={featuredArticle.title}
                    className="w-full h-full object-cover hover:scale-[1.02] transition duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
                    US Pulse News Coverage
                  </div>
                )}
              </Link>

              <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-red-100 text-red-700 px-2.5 py-0.5 text-xs font-bold uppercase">
                      Top Story
                    </span>
                    <span className="rounded-md bg-slate-100 text-slate-700 px-2.5 py-0.5 text-xs font-semibold">
                      {featuredArticle.category || 'US News'}
                    </span>
                  </div>

                  <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
                    <Link href={getArticleHref(featuredArticle)} className="hover:text-red-700 transition">
                      {featuredArticle.title}
                    </Link>
                  </h2>

                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                    {featuredArticle.summary || featuredArticle.meta_description || ''}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {featuredArticle.created_at
                      ? new Date(featuredArticle.created_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })
                      : 'Published Today'}
                  </span>
                  <Link
                    href={getArticleHref(featuredArticle)}
                    className="font-bold text-slate-900 hover:text-red-700 transition"
                  >
                    Read Full Story &rarr;
                  </Link>
                </div>
              </div>
            </section>

            {/* Articles Grid */}
            {restArticles.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                    {selectedCategory === 'All' ? 'Latest Stories' : `${selectedCategory} Coverage`}
                  </h2>
                  <span className="text-xs text-slate-500">{restArticles.length} stories</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {restArticles.map((article) => (
                    <article
                      key={article.id}
                      className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs flex flex-col justify-between hover:shadow-md transition"
                    >
                      <div>
                        <Link
                          href={getArticleHref(article)}
                          className="block aspect-video bg-slate-100 overflow-hidden"
                        >
                          {article.image_url ? (
                            <img
                              src={article.image_url}
                              alt={article.title}
                              className="w-full h-full object-cover hover:scale-[1.03] transition duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                              US Pulse News
                            </div>
                          )}
                        </Link>

                        <div className="p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-red-700 uppercase">
                              {article.category || 'US News'}
                            </span>
                            <span className="text-slate-400">
                              {article.created_at
                                ? new Date(article.created_at).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                  })
                                : ''}
                            </span>
                          </div>

                          <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug line-clamp-2">
                            <Link
                              href={getArticleHref(article)}
                              className="hover:text-red-700 transition"
                            >
                              {article.title}
                            </Link>
                          </h3>

                          <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed">
                            {article.summary || article.meta_description || ''}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-2">
                        <Link
                          href={getArticleHref(article)}
                          className="inline-flex items-center text-xs font-bold text-slate-900 hover:text-red-700 transition"
                        >
                          Read full article &rarr;
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-slate-900 text-slate-300 mt-12">
        <div className="max-w-6xl mx-auto px-4 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-bold text-white">US Pulse News</span> &copy; {new Date().getFullYear()}. All rights reserved.
          </div>
          <div className="flex items-center gap-5 text-slate-400">
            <Link href="/" className="hover:text-white transition">Home</Link>
            <Link href="/?category=Tech" className="hover:text-white transition">Tech</Link>
            <Link href="/?category=Sports" className="hover:text-white transition">Sports</Link>
            <Link href="/?category=Business" className="hover:text-white transition">Business</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-slate-500 text-sm">
          Loading US Pulse News...
        </div>
      }
    >
      <NewsFeed searchParamsPromise={searchParams} />
    </Suspense>
  );
}
