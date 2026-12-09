import { expect, test } from '@playwright/test';
import { appHooksSetup, removeListenersAndCloseApp } from './shared.spec';
import { App } from '../App';
import { EXPECTED_DETAILS_BY_PAGE, Page, Projects } from '../constants';
import { IPC_MAIN_HANDLE_MOCKS } from '../mocks';
import {
  AnalysisPO,
  MissingWeightsToastPO,
  NavPO,
  ProjectSavedToastPO,
  SaveMenuItemPO,
  SelectProjectModalPO
} from '../page-objects';
import { getPatArgumentInputs, TmpProject } from '../tmp-project';

// A discrete variable with three values in the Office_Study sample project
const MEASURE = 'reduce_lighting_loads_by_percentage';
const MEASURE_TITLE = 'Reduce Lighting Loads by Percentage';
const ARGUMENT = 'lighting_power_reduction_percent';
const VARIABLE_VALUES = [0, 30, 60];

appHooksSetup();

const getSavedWeights = (project: TmpProject) =>
  getPatArgumentInputs(project.readPat(), MEASURE, ARGUMENT).discreteVariables.map((v: any) => v.weight);

const getExportedWeights = (project: TmpProject) => {
  const osa = project.readJson(`${project.name}.json`);
  const variable = osa.analysis.problem.workflow
    .find((m: any) => m.name === MEASURE)
    .variables.find((v: any) => v.argument.name === ARGUMENT);
  const discrete = variable.uncertainty_description.attributes.find((a: any) => a.name === 'discrete');
  return discrete.values_and_weights;
};

// What the app's Project service holds for the open project
const getOpenProject = (): Promise<{ name: string; variablesMissingWeights: number }> =>
  App.page.evaluate(() => {
    const project = (window as any).angular.element(document.querySelector('[ng-app]')).injector().get('Project');
    return { name: project.getProjectName(), variablesMissingWeights: project.getMissingWeights().length };
  });

// File > Open Project, with the folder dialog answered by the mock
const openProject = async (project: TmpProject) => {
  // The mock that opened the first project is still set
  await App.removeIpcMainHandler(IPC_MAIN_HANDLE_MOCKS.showOpenDialogChannel);
  const dialogShown = App.mockIpcMainHandle(IPC_MAIN_HANDLE_MOCKS.showOpenDialogChannel, project.showOpenDialogMock);
  await App.page.evaluate(() => {
    (window as any).angular.element(document.querySelector('[ng-app]')).injector().get('SetProject').openProject();
  });
  await dialogShown;
  await App.removeAllIpcMainListeners();
  await expect.poll(async () => (await getOpenProject()).name).toBe(project.name);
};

// What PAT 3.5.0 through 3.11.0-rc1 saved after 0.85 / 0.1 / 0.05 was entered
const removeSomeWeights = (pat: any) => {
  const { discreteVariables } = getPatArgumentInputs(pat, MEASURE, ARGUMENT);
  delete discreteVariables[0].weight;
  discreteVariables[1].weight = 0.1;
  delete discreteVariables[2].weight;
};

const describeWeights = (title: string, tests: (getProject: () => TmpProject) => void, editPat?: (pat: any) => void) =>
  test.describe(title, () => {
    let project: TmpProject;

    test.beforeEach(async ({}, testInfo) => {
      project = new TmpProject(Projects.OFFICE_STUDY, testInfo.workerIndex, editPat);
      await SelectProjectModalPO.open(project.showOpenDialogMock);
      await NavPO.clickIcon(EXPECTED_DETAILS_BY_PAGE[Page.ANALYSIS].iconAlt);
    });
    test.afterEach(async () => {
      // PAT keeps its window open to ask about unsaved changes, so drop them, then
      // close the app so that it no longer holds files in the copy
      await AnalysisPO.discardChanges();
      await removeListenersAndCloseApp();
      project?.remove();
    });

    tests(() => project);
  });

test.describe('Discrete variable weights', () => {
  // Each test copies a project, and most zip it up as part of the OSA export
  test.setTimeout(120_000);

  describeWeights('entering weights', getProject => {
    test('weights with more than one decimal place are saved to pat.json', async () => {
      const inputs = await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['0.85', '0.125', '0.025']);
      for (const input of inputs) {
        await expect(input).not.toHaveClass(/ng-invalid/);
        await expect(AnalysisPO.getWeightRangeError(input)).toBeHidden();
      }

      await SaveMenuItemPO.click();
      await ProjectSavedToastPO.isOk();

      expect(getSavedWeights(getProject())).toStrictEqual([0.85, 0.125, 0.025]);
    });

    test('weights with more than one decimal place are written to the OSA', async () => {
      await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['0.85', '0.1', '0.05']);

      expect(await AnalysisPO.exportOSA()).toStrictEqual([]);

      expect(getExportedWeights(getProject())).toStrictEqual(
        [0.85, 0.1, 0.05].map((weight, i) => ({ value: VARIABLE_VALUES[i], weight }))
      );
    });

    test('blank weights share what the entered weights leave over', async () => {
      await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['0.7', '', '']);

      expect(await AnalysisPO.exportOSA()).toStrictEqual([]);

      const weights = getExportedWeights(getProject()).map((v: any) => v.weight);
      expect(weights[0]).toBe(0.7);
      expect(weights[1]).toBeCloseTo(0.15, 10);
      expect(weights[2]).toBeCloseTo(0.15, 10);
    });

    test('weights that add up to 1 only after rounding are exported', async () => {
      // 0.34 + 0.56 + 0.1 is 1.0000000000000002 in floating point
      await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['0.34', '0.56', '0.1']);

      expect(await AnalysisPO.exportOSA()).toStrictEqual([]);

      expect(getExportedWeights(getProject()).map((v: any) => v.weight)).toStrictEqual([0.34, 0.56, 0.1]);
    });

    test('the arrow keys change a weight in steps of 0.1', async () => {
      const inputs = await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['0.8', '0.85', '']);

      await inputs[0].press('ArrowUp');
      await expect(inputs[0]).toHaveValue('0.9');
      await inputs[0].press('ArrowDown');
      await inputs[0].press('ArrowDown');
      await expect(inputs[0]).toHaveValue('0.7');

      // A weight between two steps moves to the next step
      await inputs[1].press('ArrowUp');
      await expect(inputs[1]).toHaveValue('0.9');

      await SaveMenuItemPO.click();
      await ProjectSavedToastPO.isOk();
      expect(getSavedWeights(getProject()).slice(0, 2)).toStrictEqual([0.7, 0.9]);
    });

    test('a weight above 1 is marked invalid and blocks the OSA export', async () => {
      const inputs = await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['1.5', '0.1', '0.1']);
      await expect(inputs[0]).toHaveClass(/ng-invalid-max/);
      await expect(AnalysisPO.getWeightRangeError(inputs[0])).toBeVisible();
      await expect(AnalysisPO.getWeightRangeError(inputs[1])).toBeHidden();

      const errors = await AnalysisPO.exportOSA();
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(MEASURE_TITLE);
      expect(errors[0]).toContain('between 0 and 1');

      // Correcting the weight clears the message
      await inputs[0].fill('0.8');
      await expect(inputs[0]).not.toHaveClass(/ng-invalid/);
      await expect(AnalysisPO.getWeightRangeError(inputs[0])).toBeHidden();
      expect(await AnalysisPO.exportOSA()).toStrictEqual([]);
    });

    test('weights that add up to more than 1 block the OSA export', async () => {
      await AnalysisPO.fillWeights(MEASURE_TITLE, ARGUMENT, ['0.9', '0.9', '']);

      const errors = await AnalysisPO.exportOSA();
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(MEASURE_TITLE);
      expect(errors[0]).toContain('add up to more than 1 (1.8)');
    });

    test('no missing-weight warning is shown for a project with all weights saved', async () => {
      const inputs = await AnalysisPO.getWeightInputs(MEASURE_TITLE, ARGUMENT);
      await expect(inputs[0]).toHaveValue('0.33');

      await expect(MissingWeightsToastPO.toast).toHaveCount(0);
      await expect(AnalysisPO.weightMissingWarnings).toHaveCount(0);
      // Sample weights (3 x 0.33) are untouched by opening and saving the project
      await SaveMenuItemPO.click();
      await ProjectSavedToastPO.isOk();
      expect(getSavedWeights(getProject())).toStrictEqual([0.33, 0.33, 0.33]);
    });
  });

  describeWeights(
    'project saved without some weights (as PAT 3.5.0 through 3.11.0-rc1 did for weights that were not multiples of 0.1)',
    () => {
      test('a warning toast names the variable', async () => {
        await MissingWeightsToastPO.isOk();
        await expect(MissingWeightsToastPO.message).toContainText(MEASURE_TITLE);
      });

      test('each value without a saved weight is marked until a weight is entered', async () => {
        const inputs = await AnalysisPO.getWeightInputs(MEASURE_TITLE, ARGUMENT);
        await expect(inputs[0]).toHaveValue('');
        await expect(AnalysisPO.getWeightMissingWarning(inputs[0])).toBeVisible();
        await expect(AnalysisPO.getWeightMissingWarning(inputs[1])).toBeHidden();
        await expect(AnalysisPO.getWeightMissingWarning(inputs[2])).toBeVisible();
        await expect(AnalysisPO.weightMissingWarnings).toHaveCount(2);

        await inputs[0].fill('0.85');
        await expect(AnalysisPO.getWeightMissingWarning(inputs[0])).toBeHidden();
        await expect(AnalysisPO.weightMissingWarnings).toHaveCount(1);
      });

      test.describe('opening another project', () => {
        let otherProject: TmpProject;

        // Registered after the hook that closes the app, which holds files in the copy
        test.afterEach(() => otherProject?.remove());

        test('removes the warning toast', async ({}, testInfo) => {
          await MissingWeightsToastPO.isOk();

          otherProject = new TmpProject(Projects.OFFICE_STUDY, testInfo.workerIndex);
          await openProject(otherProject);

          await expect(MissingWeightsToastPO.toast).toHaveCount(0);
        });

        test('shows only the warning toast of that project', async ({}, testInfo) => {
          await MissingWeightsToastPO.isOk();

          otherProject = new TmpProject(Projects.OFFICE_STUDY, testInfo.workerIndex, removeSomeWeights);
          await openProject(otherProject);

          await expect(MissingWeightsToastPO.toast).toHaveCount(1);
        });
      });
    },
    removeSomeWeights
  );

  describeWeights(
    'manual project that still has discrete variables without a saved weight',
    () => {
      test('no warning toast is shown', async () => {
        await expect(AnalysisPO.getSelectDropdown(AnalysisPO.EXPECTED_DROPDOWN_MENUS.TYPE)).toBeVisible();
        expect((await getOpenProject()).variablesMissingWeights).toBe(1);

        await expect(MissingWeightsToastPO.toast).toHaveCount(0);
      });
    },
    pat => {
      removeSomeWeights(pat);
      pat.analysis_type = 'Manual';
    }
  );
});
