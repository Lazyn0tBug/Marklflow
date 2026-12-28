/**
 * **状态显示台上下文与子树接入 Hook** ✓
 *
 * 允许工作台任意子树组件（编辑器、预览视图、弹窗或未来插件）按具名通道直接向底栏状态显示台
 * 发布或撤下状态项，而无需通过 `App.tsx` 层层透传状态或回调。
 */

import React, {createContext, useContext, useEffect} from 'react';
import type {StatusBoard, StatusContribution} from '../../application/status/statusBoard';

const StatusBoardContext = createContext<StatusBoard | null>(null);

export interface StatusBoardProviderProps {
  readonly board: StatusBoard;
  readonly children?: React.ReactNode | undefined;
}

export const StatusBoardProvider: React.FC<StatusBoardProviderProps> = ({board, children}) => (
  <StatusBoardContext.Provider value={board}>{children}</StatusBoardContext.Provider>
);

export function useStatusBoard(): StatusBoard | null {
  return useContext(StatusBoardContext);
}

/**
 * 声明式通道贡献：组件挂载或内容更新时发布到状态显示台，卸载时自动撤下该通道。
 */
export function useStatusChannel(channelId: string, contribution: StatusContribution): void {
  const board = useStatusBoard();
  useEffect(() => {
    if (!board) return;
    board.set(channelId, contribution);
  }, [board, channelId, contribution]);

  useEffect(() => {
    if (!board) return;
    return () => {
      board.remove(channelId);
    };
  }, [board, channelId]);
}
