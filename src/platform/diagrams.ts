import type {DiagramEngineAdapter} from '@marklflow/engine';

/**
 * **宿主扩展图形引擎适配器表（平台无关存储）** ✓。
 *
 * 桌面端启动探测到 `conf/markflow.toml` 显式启用本机 PlantUML / Graphviz 后写入；
 * Web 端保持空表，零浏览器包体增量，渲染与导出链路通过 `EnginePorts.diagramAdapters` 统一读取 ✓。
 */
let hostDiagramAdapters: readonly DiagramEngineAdapter[] = [];

export function getHostDiagramAdapters(): readonly DiagramEngineAdapter[] {
  return hostDiagramAdapters;
}

export function setHostDiagramAdapters(adapters: readonly DiagramEngineAdapter[]): void {
  hostDiagramAdapters = [...adapters];
}
