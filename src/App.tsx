import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { ThemeProvider } from '@/components/shell/ThemeProvider';
import { AgreementPage } from '@/pages/AgreementPage';
import { HomePage } from '@/pages/HomePage';
import { LabRouterPage } from '@/pages/LabRouterPage';

function SlugRoute() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const legacy = slug?.match(/^lab-(.+)\.html$/);
  if (legacy) {
    return <Navigate to={`/${legacy[1]}${location.search}${location.hash}`} replace />;
  }
  return <LabRouterPage />;
}

function NotFoundPage() {
  return (
    <div className="not-found">
      <span>404 · 这一页夹在书里了</span>
      <h1>没有找到这页小册</h1>
      <p>地址可能写错了，或者这一课还没有收进目录。</p>
      <a className="btn-red" href="/">
        回到地理小册
      </a>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/agreement" element={<AgreementPage />} />
          <Route path="/:slug" element={<SlugRoute />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  );
}
