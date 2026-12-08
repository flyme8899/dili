import { lazy, Suspense, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { allPages, getPage } from '@/data/catalog';
import { hasLab, labLoaders } from '@/labs/registry';

const lazyLabs = Object.fromEntries(
  Object.entries(labLoaders).map(([slug, loader]) => [slug, lazy(loader)]),
) as Record<keyof typeof labLoaders, ReturnType<typeof lazy>>;

export function LabRouterPage() {
  const { slug } = useParams<{ slug: string }>();
  const page = slug ? getPage(slug) : undefined;

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [slug]);

  if (!slug || !page || !hasLab(slug)) {
    return (
      <div className="not-found lab-not-found">
        <span>没有这一页 · 404</span>
        <h1>这一课还没收进小册</h1>
        <p>全站目录共有 65 个实验，可以从首页目录里重新选一页。</p>
        <div className="nf-links">
          <Link className="btn-red" to="/">
            回到目录
          </Link>
          <Link className="btn-link" to={`/${allPages[0].slug}`}>
            从第一课开始 →
          </Link>
        </div>
      </div>
    );
  }

  const Lab = lazyLabs[page.slug];
  return (
    <Suspense fallback={<LabLoading page={page.lab} />}>
      <Lab />
    </Suspense>
  );
}

function LabLoading({ page }: { page: string }) {
  return (
    <div className="lab-loading">
      <div className="ll-book">
        <i />
        <i />
      </div>
      <span>正在翻开《{page}》</span>
    </div>
  );
}
