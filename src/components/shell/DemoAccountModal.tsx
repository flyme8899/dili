import { Link } from 'react-router-dom';
import { totalPages } from '@/data/catalog';
import { IconClose } from './Icons';

export function DemoAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="modal-layer" role="dialog" aria-modal="true" aria-label="账号与会员信息">
      <button className="modal-scrim" type="button" aria-label="关闭" onClick={onClose} />
      <div className="account-card">
        <button className="modal-close" type="button" onClick={onClose} aria-label="关闭">
          <IconClose />
        </button>
        <span className="account-kicker">本地离线畅享版</span>
        <h2>账号与会员</h2>
        <p className="account-lead">
          当前运行的是本地 1:1 复刻教学版，不连接原站账号与支付服务。全部 {totalPages} 课已离线解锁，
          课堂上可直接打开任意实验。
        </p>
        <div className="account-grid">
          <div>
            <span>登录状态</span>
            <b>本地访客</b>
          </div>
          <div>
            <span>会员权益</span>
            <b>全站已解锁</b>
          </div>
          <div>
            <span>学习记录</span>
            <b>保存在本机</b>
          </div>
          <div>
            <span>云同步</span>
            <b>未连接</b>
          </div>
        </div>
        <div className="account-actions">
          <button type="button" className="btn-red" onClick={onClose}>
            继续看小册
          </button>
          <Link className="btn-link" to="/agreement" onClick={onClose}>
            查看会员服务协议 →
          </Link>
        </div>
      </div>
    </div>
  );
}
