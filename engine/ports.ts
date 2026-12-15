/**
 * **端口装配子门面** ✓（R4 门面族 ✓）：装配链（tests/setup → `platform/web/enginePorts`）**不走聚合门面** ✓
 * ⇒⇒ 聚合门面会在 mock 注册前把整个引擎拉进模块注册表 ⇒⇒ 单测的 `vi.mock` 对已加载模块的内部绑定失效 ✓；
 * 装配只需要端口表一个模块 ⇒⇒ 这里给最小面 ✓（与 `engine/scheduling` 同理 ✓）。
 */

// **只导 install** ✓（④ 清单审查 ✓）：取端口是引擎内部动作 ✓——装配链只装配不取回 ✓。
export {installEnginePorts} from './src/export/enginePorts';
export type {
  EnginePorts,
  DomHost,
  DomElement,
  DomElementList,
  DomContainer,
  XmlDocument,
} from './src/export/enginePorts';
