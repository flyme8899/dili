import { Link } from 'react-router-dom';
import { agreementMeta, agreementSections, localCloneNotice } from '@/data/agreement';
import { HandWobbleDefs } from '@/components/shell/HandWobbleDefs';

export function AgreementPage() {
  return (
    <div className="ga-page">
      <HandWobbleDefs />
      <nav className="ga-page-nav">
        <Link className="ga-back-link" to="/">
          ← 回到地理小册
        </Link>
      </nav>
      <main className="ga-page-main">
        <article className="ga-letter" style={{ width: 'min(760px, 100%)', margin: '0 auto' }}>
          <header className="ga-letter-head">
            <span className="ga-seal">{agreementMeta.operator}</span>
            <h1>{agreementMeta.title}</h1>
            <p className="ga-letter-desc">
              ICP 备案：{agreementMeta.icp} · 生效日期：{agreementMeta.effectiveDate} · 客服邮箱：{agreementMeta.contactEmail}
            </p>
          </header>
          <div className="ga-body">
            {agreementSections.map((section) => (
              <section key={section.heading}>
                <h2>{section.heading}</h2>
                {section.items.map((item) => (
                  <p key={item}>{item}</p>
                ))}
              </section>
            ))}
          </div>
          <aside className="ga-notice">{localCloneNotice}</aside>
          <footer className="ga-letter-foot">
            <span>{agreementMeta.operator}</span>
            <span>{agreementMeta.effectiveDate}</span>
          </footer>
        </article>
      </main>
    </div>
  );
}
