import { Suspense } from 'react';
import { supabaseAdmin } from '@/lib/supabase';

interface Article {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  category: string;
  why_it_matters: string | null;
  image_url: string;
  source_name: string | null;
  created_at: string;
}

async function ArticlesFeed() {
  const { data: articles, error } = await supabaseAdmin
    .from('articles')
    .select(
      'id, title, slug, excerpt, category, why_it_matters, image_url, source_name, created_at'
    )
    .order('created_at', { ascending: false })
    .limit(12);

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        تعذر تحميل المقالات حالياً. تأكد من إعدادات Supabase في ملف .env.local.
      </div>
    );
  }

  if (!articles || articles.length === 0) {
    return (
      <div className="rounded-xl border bg-white p-10 text-center">
        <h2 className="text-lg font-semibold text-slate-800">
          لا توجد مقالات منشورة حتى الآن
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          بمجرد تشغيل مسار الجلب التلقائي وإضافة مفاتيح API، ستظهر المقالات هنا تلقائياً.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      {(articles as Article[]).map((article) => (
        <article
          key={article.id}
          className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md"
        >
          <img
            src={article.image_url}
            alt={article.title}
            className="h-48 w-full object-cover"
          />
          <div className="flex flex-1 flex-col p-5">
            <div className="mb-2 flex items-center justify-between text-xs font-medium text-blue-700">
              <span className="rounded bg-blue-50 px-2 py-0.5">
                {article.category}
              </span>
              <span className="text-slate-400">
                {article.source_name || 'News Wire'}
              </span>
            </div>

            <h2 className="text-lg font-bold leading-snug text-slate-900">
              {article.title}
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {article.excerpt}
            </p>

            {article.why_it_matters && (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                <span className="font-semibold text-slate-900">
                  Why it matters:{' '}
                </span>
                {article.why_it_matters}
              </div>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              US Pulse News
            </h1>
            <p className="text-sm text-slate-500">
              Automated US headlines, analysis, and daily updates
            </p>
          </div>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
            Live Feed
          </span>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 py-8">
        <Suspense
          fallback={
            <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">
              جاري تحميل المقالات...
            </div>
          }
        >
          <ArticlesFeed />
        </Suspense>
      </section>
    </main>
  );
}