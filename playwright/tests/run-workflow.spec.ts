import { expect, test } from '@playwright/test';
import { appHooksSetup, removeListenersAndCloseApp } from './shared.spec';
import { EXPECTED_DETAILS_BY_PAGE, Page, Projects } from '../constants';
import { AnalysisPO, DeleteResultsModalPO, NavPO, OsaErrorsModalPO, RunPO, SelectProjectModalPO } from '../page-objects';
import { getPatArgumentInputs, TmpProject } from '../tmp-project';

// A run exports the OSA, deletes the results of the previous run, then starts the server.
// These tests stop at the server start (it is made to fail), so they need no server.

appHooksSetup();

const describeRun = (
  title: string,
  source: Projects,
  tests: (getProject: () => TmpProject, getDatapointIDs: () => string[]) => void,
  editPat?: (pat: any) => void
) =>
  test.describe(title, () => {
    let project: TmpProject;
    let datapointIDs: string[];

    test.beforeEach(async ({}, testInfo) => {
      project = new TmpProject(source, testInfo.workerIndex, editPat);
      // The sample projects were run before: every datapoint has an ID and a run date
      datapointIDs = project.readPat().datapoints.map((datapoint: any) => datapoint.id);
      expect(datapointIDs.length).toBeGreaterThan(0);
      datapointIDs.forEach(id => project.addLocalResult(id));

      await SelectProjectModalPO.open(project.showOpenDialogMock);
      await NavPO.clickIcon(EXPECTED_DETAILS_BY_PAGE[Page.RUN].iconAlt);
      await RunPO.failServerStart();
    });
    test.afterEach(async () => {
      // PAT keeps its window open to ask about unsaved changes, so drop them, then
      // close the app so that it no longer holds files in the copy
      await AnalysisPO.discardChanges();
      await removeListenersAndCloseApp();
      project?.remove();
    });

    tests(
      () => project,
      () => datapointIDs
    );
  });

const confirmDeleteResults = async () => {
  await DeleteResultsModalPO.isTitleOk();
  await DeleteResultsModalPO.clickButton(DeleteResultsModalPO.EXPECTED_FOOTER_BUTTONS.OK);
};

const expectOldRunKept = async (project: TmpProject, datapointIDs: string[]) => {
  for (const id of datapointIDs) {
    expect(project.hasLocalResult(id)).toBe(true);
  }
  expect(await RunPO.getAnalysisState()).toStrictEqual({
    analysisID: project.readPat().analysisID,
    datapointIDs
  });
  expect(project.filesWithExtension('zip')).toStrictEqual([]);
};

test.describe('Run workflow and the results of the previous run', () => {
  // Each test copies a project, and most zip it up as part of the OSA export
  test.setTimeout(120_000);

  describeRun('manual analysis', Projects.OFFICE_HVAC, (getProject, getDatapointIDs) => {
    test('"Run Entire Workflow" deletes the old results once the OSA is exported', async () => {
      await RunPO.clickButton(RunPO.EXPECTED_BUTTONS.RUN_ENTIRE_WORKFLOW);
      await confirmDeleteResults();

      await expect(RunPO.progressBar).toHaveText(RunPO.EXPECTED_PROGRESS_BAR_TEXT.SERVER_ERROR, { timeout: 60_000 });
      expect(getProject().filesWithExtension('zip')).toHaveLength(1);
      for (const id of getDatapointIDs()) {
        expect(getProject().hasLocalResult(id)).toBe(false);
      }
      expect((await RunPO.getAnalysisState()).analysisID).toBeNull();
      // The run buttons are back
      await expect(RunPO.getButton(RunPO.EXPECTED_BUTTONS.RUN_ENTIRE_WORKFLOW)).toBeVisible();
    });

    test('"Run Selected" deletes the old results of the selected datapoints only', async () => {
      const selectedID = getDatapointIDs()[1];
      await RunPO.getCheckboxButtonFor(RunPO.datapoints.nth(1)).click();
      await RunPO.clickButton(RunPO.EXPECTED_BUTTONS.RUN_SELECTED);
      await confirmDeleteResults();

      await expect(RunPO.progressBar).toHaveText(RunPO.EXPECTED_PROGRESS_BAR_TEXT.SERVER_ERROR, { timeout: 60_000 });
      for (const id of getDatapointIDs()) {
        expect(getProject().hasLocalResult(id)).toBe(id !== selectedID);
      }
    });

    test('canceling the "Delete Local Results?" modal keeps the old results', async () => {
      await RunPO.clickButton(RunPO.EXPECTED_BUTTONS.RUN_ENTIRE_WORKFLOW);
      await DeleteResultsModalPO.isTitleOk();
      await DeleteResultsModalPO.clickButton(DeleteResultsModalPO.EXPECTED_FOOTER_BUTTONS.CANCEL);

      await expect(DeleteResultsModalPO.dialog).toHaveCount(0);
      await expectOldRunKept(getProject(), getDatapointIDs());
    });
  });

  describeRun(
    'manual analysis that cannot be exported',
    Projects.OFFICE_HVAC,
    (getProject, getDatapointIDs) => {
      test('"Run Entire Workflow" shows the OSA errors and keeps the old results', async () => {
        await RunPO.clickButton(RunPO.EXPECTED_BUTTONS.RUN_ENTIRE_WORKFLOW);
        await confirmDeleteResults();

        await OsaErrorsModalPO.isOk();
        await expect(OsaErrorsModalPO.errors).toHaveCount(1);
        await expect(OsaErrorsModalPO.errors).toContainText('illegal character');
        await expectOldRunKept(getProject(), getDatapointIDs());

        // The run buttons are back
        await OsaErrorsModalPO.clickButton(OsaErrorsModalPO.EXPECTED_FOOTER_BUTTONS.OK);
        await expect(RunPO.getButton(RunPO.EXPECTED_BUTTONS.RUN_ENTIRE_WORKFLOW)).toBeVisible();
      });
    },
    pat => {
      pat.analysisName = 'Office.HVAC';
    }
  );

  describeRun(
    'algorithmic analysis with discrete weights that add up to more than 1',
    Projects.OFFICE_STUDY,
    (getProject, getDatapointIDs) => {
      test('running the workflow shows the OSA errors and keeps the old results', async () => {
        await RunPO.runEntireWorkflowWithoutServer();
        await confirmDeleteResults();

        await OsaErrorsModalPO.isOk();
        await expect(OsaErrorsModalPO.errors).toHaveCount(1);
        await expect(OsaErrorsModalPO.errors).toContainText('add up to more than 1 (1.8)');
        await expectOldRunKept(getProject(), getDatapointIDs());
      });
    },
    pat => {
      const { discreteVariables } = getPatArgumentInputs(
        pat,
        'reduce_lighting_loads_by_percentage',
        'lighting_power_reduction_percent'
      );
      discreteVariables[0].weight = 0.9;
      discreteVariables[1].weight = 0.9;
      discreteVariables[2].weight = '';
    }
  );
});
