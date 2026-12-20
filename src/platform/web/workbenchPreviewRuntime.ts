import {PreviewRuntime, derivePreviewView, type PreviewView} from '../../application/rendering';
import type {DocumentSessions} from '../../application/sessions/documentSessions';
import {createSharedPreviewRuntimePorts, type ResourceSetProvider} from '../rendering';

export {derivePreviewView, type PreviewView, type ResourceSetProvider};

/**
 * **Web 预览运行时薄适配器** ✓：编排、缓存、状态机与渲染管线均已解耦至共享层
 *（`src/application/rendering` + `src/platform/rendering` ✓），此处仅保留 Web 默认装配入口 ✓。
 */
export class WorkbenchPreviewRuntime extends PreviewRuntime {
  constructor(sessions: DocumentSessions, resourceSets?: ResourceSetProvider) {
    super(sessions, createSharedPreviewRuntimePorts({resourceSets}));
  }
}
