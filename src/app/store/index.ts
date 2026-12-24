import { create } from 'zustand';
import { createCoreSlice } from './core';
import { createTasksSlice } from './tasks';
import { createNotesSlice } from './notes';
import { createTimerSlice } from './timer';
import { createWorkspaceSlice } from './workspace';
import { createSyncSlice } from './sync';
import type { AppStore } from './types';

export const useApp = create<AppStore>()((...a) => ({
  ...createCoreSlice(...a),
  ...createTasksSlice(...a),
  ...createNotesSlice(...a),
  ...createTimerSlice(...a),
  ...createWorkspaceSlice(...a),
  ...createSyncSlice(...a),
}));

export const useStore = useApp;
export type { AppStore };
export type { BlockStatusInfo } from './types';
