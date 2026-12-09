import { expect, Locator } from '@playwright/test';
import { App } from '../../App';
import { MeasureTypes, Page } from '../../constants';
import { PagePO } from './page.po';

const WEIGHT_INPUT_SELECTOR = 'input[ng-model="discreteVariable.weight"]';

export class AnalysisPO extends PagePO {
  static readonly EXPECTED_PAGE = Page.ANALYSIS;
  static readonly EXPECTED_DROPDOWN_MENUS = {
    TYPE: 'selectedAnalysisType',
    ALGORITHMIC_METHOD: 'selectedSamplingMethod',
    DEFAULT_SEED_MODEL: 'defaultSeed',
    DEFAULT_WEATHER_FILE: 'defaultWeatherFile'
  };
  static EXPECTED_TITLE: string;

  static get detailsSection(): Locator {
    return this.container.locator('.gray-top');
  }

  static getSelectDropdown(ngModel: string) {
    return this.detailsSection.locator(`select[ng-model="${ngModel}"]`);
  }

  static getSelectedOptionFor(selectDropdown: Locator) {
    return selectDropdown.locator('option[selected="selected"]');
  }

  static getMeasures(measureType: MeasureTypes) {
    return this.container
      .locator(`.analysis-custom:not(.panel-default):below(.measure-type:text("${measureType}"))`)
      .first();
  }

  static async getTitlesOfMeasures(measures: Locator) {
    const allInnerTexts = await measures
      .locator(
        'div:not(.analysis-descriptions) > uib-accordion > .panel-group > .panel-default > .panel-heading > .panel-title > .accordion-toggle > span'
      )
      .allInnerTexts();
    return allInnerTexts.map(innerText => innerText.trim().replace(/\n/g, ''));
  }

  static async isDropdownSelectedValueOk(ngModel: string, expectedSelectedValue?: string) {
    if (expectedSelectedValue !== undefined) {
      const selectDropdown = this.getSelectDropdown(ngModel);
      await expect(selectDropdown).toBeVisible();
      expect(await this.getSelectedOptionFor(selectDropdown).innerText()).toBe(expectedSelectedValue);
    } else {
      await expect(this.getSelectDropdown(ngModel)).toBeHidden();
    }
  }

  static async areMeasuresOk(measureType: MeasureTypes, expectedMeasureTitles: string[]) {
    const measures = this.getMeasures(measureType);
    const titles = await this.getTitlesOfMeasures(measures);
    expect(titles).toStrictEqual(expectedMeasureTitles);
  }

  static async isTitleOk() {
    expect(await this.getTitle()).toHaveText(this.EXPECTED_TITLE ?? this.EXPECTED_PAGE);
  }

  static getMeasureToggle(measureTitle: string) {
    return this.container.locator('.panel-title > .accordion-toggle', { hasText: measureTitle }).first();
  }

  /**
   * Weight inputs of one discrete variable, in the order its values are listed.
   * Expands the measure's panel if it is collapsed.
   */
  static async getWeightInputs(measureTitle: string, argumentName: string): Promise<Locator[]> {
    const allInputs = this.container.locator(WEIGHT_INPUT_SELECTOR);
    await allInputs.first().waitFor({ state: 'attached' });
    const indexes = await allInputs.evaluateAll(
      (inputs, name) =>
        inputs
          .map((input, index) => ((window as any).angular.element(input).scope().argument.name === name ? index : -1))
          .filter(index => index !== -1),
      argumentName
    );
    const weightInputs = indexes.map(index => allInputs.nth(index));
    if (weightInputs.length > 0 && !(await weightInputs[0].isVisible())) {
      await this.getMeasureToggle(measureTitle).click();
      await weightInputs[0].waitFor({ state: 'visible' });
    }
    return weightInputs;
  }

  /** The row (value, weight, messages) that a weight input belongs to */
  static getWeightRow(weightInput: Locator) {
    return weightInput.locator('xpath=ancestor::div[contains(@class, "row")][1]');
  }

  static getWeightRangeError(weightInput: Locator) {
    return this.getWeightRow(weightInput).locator('.discrete-weight-error');
  }

  static getWeightMissingWarning(weightInput: Locator) {
    return this.getWeightRow(weightInput).locator('.discrete-weight-missing');
  }

  static get weightMissingWarnings(): Locator {
    return this.container.locator('.discrete-weight-missing:visible');
  }

  static async fillWeights(measureTitle: string, argumentName: string, weights: string[]) {
    const inputs = await this.getWeightInputs(measureTitle, argumentName);
    expect(inputs.length).toBe(weights.length);
    for (let i = 0; i < weights.length; ++i) {
      await inputs[i].fill(weights[i]);
    }
    return inputs;
  }

  /** Marks the project as unmodified, so that closing the app does not ask to save it */
  static async discardChanges() {
    if (App.isClosed) return;
    await App.page.evaluate(() =>
      (window as any).angular.element(document.querySelector('[ng-app]')).injector().get('Project').setModified(false)
    );
  }

  /** Runs the app's own OSA export and returns its errors (empty when the OSA was written) */
  static async exportOSA(): Promise<string[]> {
    return App.page.evaluate(
      () =>
        new Promise<string[]>(resolve => {
          const injector = (window as any).angular.element(document.querySelector('[ng-app]')).injector();
          injector
            .get('Project')
            .exportOSA()
            .then(
              () => resolve([]),
              (errors: string[]) => resolve(errors ?? ['export failed'])
            );
        })
    );
  }
}
