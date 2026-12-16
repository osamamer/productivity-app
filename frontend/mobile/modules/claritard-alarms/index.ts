import { requireOptionalNativeModule } from 'expo';

export const deviceAlarms = requireOptionalNativeModule<{
  sync(owner: string, schedule: string | null, confirmed: string[]): Promise<string[]>;
  access(): 'ready' | 'exact' | 'screen';
  settings(): void;
}>('ClaritardAlarms');
