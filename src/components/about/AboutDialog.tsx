import React, {useState} from 'react';
import {Info} from 'lucide-react';
import {Button} from '../controls/Button';
import {DialogShell} from '../controls/Dialog';

/**
 * **关于 MarkFlow** ⇒⇒ 版本、构建与许可 ⇒⇒ 外加一键复制版本信息（报问题用）⇒⇒⇒④
 *
 * **只读、低频** ⇒⇒ 不放规划、不放验收清单 ⇒⇒ 那些是开发过程，不是产品信息 ⇒⇒⇒④
 * **不打开外部链接** ⇒⇒ 桌面端能力清单不放行打开网址（`main-shell`）⇒⇒ 这里只写文字 ⇒⇒⇒④
 * **数据由调用方给** ⇒⇒ 组件不碰 `navigator`、不读构建注入 ⇒⇒ 单测可直接喂 ⇒⇒⇒④
 */
export interface AboutDialogProps {
  /** 应用版本（`package.json`）。 */
  version: string;
  /** 这一份前端构建的 commit 短哈希 ⇒⇒ 没注入时是 `unknown`。 */
  buildCommit: string;
  /** 运行环境：桌面版或 Web 版。 */
  runtime: 'desktop' | 'web';
  /** 浏览器内核与系统的一行描述 ⇒⇒ 只进复制的文本，不显示 ⇒⇒⇒④ */
  userAgent: string;
  /** 复制纯文本 ⇒⇒ 成功返回 true ⇒⇒⇒④ */
  copyText: (text: string) => Promise<boolean>;
  onClose: () => void;
}

const RUNTIME_LABEL = {desktop: '桌面版', web: 'Web 版'} as const;

/** **复制出去的那段文字** ⇒⇒ 报问题时整段贴上即可 ⇒⇒⇒④ */
export function aboutSummary(
  props: Pick<AboutDialogProps, 'version' | 'buildCommit' | 'runtime' | 'userAgent'>,
): string {
  return [
    'MarkFlow 墨流',
    '版本：' + props.version,
    '构建：' + props.buildCommit,
    '运行环境：' + RUNTIME_LABEL[props.runtime],
    '内核：' + props.userAgent,
  ].join('\n');
}

export const AboutDialog: React.FC<AboutDialogProps> = (props) => {
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const onCopy = async () => {
    setCopy((await props.copyText(aboutSummary(props))) ? 'done' : 'failed');
  };
  const rows: ReadonlyArray<[string, string]> = [
    ['版本', props.version],
    ['构建', props.buildCommit],
    ['运行环境', RUNTIME_LABEL[props.runtime]],
  ];
  return (
    <DialogShell
      titleId="about-dialog-title"
      descriptionId="about-dialog-description"
      initialFocus="#about-dialog-close"
      onClose={props.onClose}
      className="w-full max-w-sm p-5"
    >
      <div className="flex items-center gap-3 mb-3">
        <div className="p-2 rounded-lg bg-primary-bright/10 text-primary-ink border border-primary-bright/20">
          <Info className="w-5 h-5" />
        </div>
        <div>
          <h2 id="about-dialog-title" className="text-base font-semibold">
            关于 MarkFlow 墨流
          </h2>
          <p id="about-dialog-description" className="text-xs text-ink-muted">
            Markdown 写作、排版与多格式导出工作台
          </p>
        </div>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs mb-4 select-text">
        {rows.map(([label, value]) => (
          <React.Fragment key={label}>
            <dt className="text-ink-muted">{label}</dt>
            <dd className="text-ink font-mono wrap-anywhere">{value}</dd>
          </React.Fragment>
        ))}
      </dl>
      <p className="text-[0.6875rem] text-ink-muted leading-normal mb-4">
        以 MIT 许可发布，© 2026 Lazyn0tBug。所用第三方组件及其许可见项目仓库中的
        THIRD_PARTY_NOTICES.md。
      </p>
      <div className="flex items-center justify-end gap-2">
        <span role="status" className="text-[0.6875rem] text-ink-muted mr-auto">
          {copy === 'done' ? '已复制' : copy === 'failed' ? '复制失败，请手动选中上面的信息' : ''}
        </span>
        <Button variant="outline" size="sm" onClick={() => void onCopy()}>
          复制版本信息
        </Button>
        <Button id="about-dialog-close" variant="secondary" size="sm" onClick={props.onClose}>
          关闭
        </Button>
      </div>
    </DialogShell>
  );
};
