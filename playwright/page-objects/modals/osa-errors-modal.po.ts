import { Locator } from '@playwright/test';
import { ModalPO } from './modal.po';

export class OsaErrorsModalPO extends ModalPO {
  static readonly EXPECTED_TITLE = 'OSA Errors';
  static readonly EXPECTED_FOOTER_BUTTONS = {
    OK: 'OK'
  };

  static get errors(): Locator {
    return this.dialog.locator('.modal-text[ng-repeat]');
  }
}
