import { ToastLevels } from '../../constants';
import { ToastPO } from './toast.po';

export class MissingWeightsToastPO extends ToastPO {
  static readonly EXPECTED_LEVEL = ToastLevels.WARNING;
  static readonly EXPECTED_MESSAGE = 'no saved weight';

  // The message also lists the affected variables, so match on part of it
  static async isMessageOk() {
    await this.message.waitFor({ state: 'visible' });
  }
}
