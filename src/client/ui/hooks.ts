import { orchestrator, runner, ui } from '../app';
import { useStore } from '../store';

export const useRun = () => useStore(runner.store);
export const useSnap = () => useStore(runner.store).snap;
export const useOrch = () => useStore(orchestrator.store);
export const useUi = () => useStore(ui);
