// **第一个导入** ✓ ⇒⇒ 启动打点的钟 ⇒⇒ 它一执行就记 `script` ⇒⇒ 必须排在所有模块前面（《启动与加载》§2）✓。
import {startupClock} from '@/src/platform/web/startupTiming';
// **第二个导入** ✓ ⇒⇒ 导入即开始读库 ⇒⇒ 与其余模块的求值、第一次渲染重叠（《启动与加载》§4）✓。
import '@/src/platform/web/beginStartupRead';
import './styles/document.css';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {ErrorBoundary} from './components/ErrorBoundary';
import {installWindowCapture, reactSource, reportCapture} from '@/src/platform/web/capture';

/** 浏览器的两个捕获点 ✓（脚本错误 ✓ 与未处理的拒绝 ✓）。 */
installWindowCapture();
// 走到这里 ⇒⇒ 所有静态导入的模块都执行完了 ✓ ⇒⇒ `script`→`modules` 就是模块求值那一段 ✓。
startupClock.mark('modules');

createRoot(document.getElementById('root')!, {
  // 被边界接住的错误 ⇒ **由边界报** ✓（它知道"起不来"还是"这一部分" ✓）
  // ⇒⇒ 这里什么都不做 ✓ ⇒⇒ React 默认的那句控制台输出也就不响了 ✓
  // ⇒⇒ 控制台里只有消息端口那一份 ✓（原始文本只在一处 ✓）。
  onCaughtError: () => {},
  // 没有边界接住的 ⇒ 整个工作台起不来 ⇒ 这里报 ✓。
  onUncaughtError: (error, info) => {
    void reportCapture('startup', error, reactSource(info.componentStack));
  },
}).render(
  <ErrorBoundary root fallback={<p role="alert">工作台没能完整显示，请重新加载窗口。</p>}>
    <App />
  </ErrorBoundary>,
);
