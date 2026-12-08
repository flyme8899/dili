import type {
  BaseLab3DState,
  LabEngine3DBridge,
  Scene3DHandle,
  Scene3DModule,
  Scene3DMountContext,
} from '@/contracts/scene3d';

export interface StubSceneOptions {
  readonly title: string;
  readonly subtitle: string;
  readonly book: string;
  readonly accent: string;
}

/**
 * 3D 视觉助手（Pi）接管前的占位场景。
 * 它严格实现 Scene3DModule / Scene3DHandle 契约：可在 Theater3D 中挂载、入场、退场与销毁，
 * 但 `getImplementedSceneSlugs()` 不会把它计入“已实现”，避免掩盖真实交付进度。
 */
export function createStubScene<TState extends BaseLab3DState = BaseLab3DState>(
  slug: string,
  options: StubSceneOptions,
): Scene3DModule<TState> {
  return {
    async prepareStage() {
      return { slug, prepared: true };
    },
    async mountScene(ctx: Scene3DMountContext<TState>): Promise<Scene3DHandle> {
      const canvas = document.createElement('canvas');
      canvas.className = 'th-gl th-gl-stub';
      canvas.setAttribute('aria-label', `${options.title} 三维场景占位`);
      const before = ctx.win.querySelector('.th-vig');
      ctx.win.insertBefore(canvas, before);

      const label = document.createElement('div');
      label.className = 'l3 l3-t stub-scene-label';
      label.textContent = `${options.book} · ${options.title}`;
      ctx.layer.append(label);

      const engine: LabEngine3DBridge<TState> = ctx.engine;
      let frame = 0;
      let raf = 0;
      let destroyed = false;
      const start = performance.now();

      const draw = () => {
        if (destroyed) return;
        const width = ctx.win.clientWidth || 1280;
        const height = ctx.win.clientHeight || 720;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
          canvas.width = Math.round(width * dpr);
          canvas.height = Math.round(height * dpr);
          canvas.style.width = `${width}px`;
          canvas.style.height = `${height}px`;
        }
        const context = canvas.getContext('2d');
        if (!context) return;
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
        context.clearRect(0, 0, width, height);

        const elapsed = (performance.now() - start) / 1000;
        const sky = context.createLinearGradient(0, 0, 0, height);
        sky.addColorStop(0, '#eee6d5');
        sky.addColorStop(0.58, '#fbf7ec');
        sky.addColorStop(1, '#d7c9ae');
        context.fillStyle = sky;
        context.fillRect(0, 0, width, height);

        const cx = width * 0.5;
        const cy = height * 0.47;
        const radius = Math.min(width, height) * 0.23;

        context.save();
        context.translate(cx, cy);
        context.rotate(Math.sin(elapsed * 0.35) * 0.035);
        const glow = context.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.1, 0, 0, radius * 1.1);
        glow.addColorStop(0, '#f7e7bd');
        glow.addColorStop(1, options.accent);
        context.beginPath();
        context.arc(0, 0, radius, 0, Math.PI * 2);
        context.fillStyle = glow;
        context.fill();
        context.strokeStyle = '#2f261e';
        context.lineWidth = 1.4;
        context.stroke();

        context.globalAlpha = 0.35;
        context.strokeStyle = '#2f261e';
        context.lineWidth = 0.7;
        for (let index = -2; index <= 2; index += 1) {
          context.beginPath();
          context.ellipse(0, 0, radius, Math.abs(radius * Math.cos(index * 0.48)), 0, 0, Math.PI * 2);
          context.stroke();
        }
        for (let index = -2; index <= 2; index += 1) {
          context.beginPath();
          context.ellipse(0, 0, Math.abs(radius * Math.cos(index * 0.48)), radius, 0, 0, Math.PI * 2);
          context.stroke();
        }
        context.globalAlpha = 1;

        context.beginPath();
        context.moveTo(-radius * 0.16, radius + 8);
        context.lineTo(radius * 0.16, radius + 8);
        context.lineTo(radius * 0.3, radius + 24);
        context.lineTo(-radius * 0.3, radius + 24);
        context.closePath();
        context.fillStyle = '#d4ad78';
        context.fill();
        context.strokeStyle = '#2f261e';
        context.stroke();
        context.restore();

        context.fillStyle = 'rgba(47, 38, 30, .78)';
        context.font = '600 13px "DM Sans", "PingFang SC", sans-serif';
        context.textAlign = 'center';
        context.fillText('三维书房舞台 · 占位 Stub', cx, cy + radius + 62);
        context.font = '400 11px "PingFang SC", sans-serif';
        context.fillStyle = 'rgba(47, 38, 30, .55)';
        context.fillText(options.subtitle, cx, cy + radius + 82);
        context.fillText('等待 3D 视觉助手按 scene3d.ts 契约接入完整场景', cx, cy + radius + 100);
        context.font = '400 10px "DM Sans", sans-serif';
        context.fillStyle = 'rgba(47, 38, 30, .35)';
        context.fillText(`/${slug} · step ${engine.state.step + 1} · ${engine.state.view}`, cx, cy + radius + 122);

        frame += 1;
        raf = requestAnimationFrame(draw);
      };

      draw();

      ctx.onPhase('open');

      return {
        open() {
          canvas.classList.add('stub-open');
          ctx.onPhase('open');
        },
        close(done) {
          ctx.onPhase('closing');
          canvas.classList.add('stub-closing');
          window.setTimeout(() => {
            done();
            ctx.engine.finishClose();
          }, 420);
        },
        destroy() {
          destroyed = true;
          cancelAnimationFrame(raf);
          canvas.remove();
          label.remove();
          engine.setPaused2d(false);
        },
      };
    },
  };
}

export const stubFrameState = (frame: number) => frame;
