/**
 * **主入口的第二个导入** ✓ ⇒⇒ 导入即开始读库（《启动与加载》§4 ✓）。
 *
 * 单独一个文件 ⇒⇒ 因为 ES 模块里"在其余导入求值之前执行一行"只能靠导入次序 ⇒⇒
 * ⇒⇒ 槽本身（`startupRead.ts`）没有副作用 ⇒⇒ 谁导入它都不会去读库 ✓。
 */
import {beginStartupRead} from './startupRead';

beginStartupRead();
