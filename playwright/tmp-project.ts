import * as fs from 'fs';
import * as path from 'path';
import { PROJECT_PATHS, Projects, TMP_TEST_PATH } from './constants';
import { ShowOpenDialogMock } from './mocks';

let copyCount = 0;

/**
 * Private copy of a sample project for tests that edit or save it, so the shared
 * `.tmp-test` projects read by the Parallel tests are never modified.
 */
export class TmpProject {
  /** Folder name, which PAT uses as the project name (and as the analysis name if none is saved) */
  readonly name: string;
  readonly dir: string;

  constructor(source: Projects, workerIndex: number, editPat?: (pat: any) => void) {
    this.name = `${source}_copy_${workerIndex}_${process.pid}_${copyCount++}`;
    this.dir = `${TMP_TEST_PATH}/${this.name}`;
    fs.cpSync(PROJECT_PATHS[source], this.dir, { recursive: true });
    // Drop the OSA exported with the sample project, so tests only read their own export
    for (const extension of ['json', 'zip']) {
      fs.rmSync(path.join(this.dir, `${source}.${extension}`), { force: true });
    }
    if (editPat) {
      const pat = this.readPat();
      editPat(pat);
      fs.writeFileSync(this.patPath, JSON.stringify(pat, null, 2));
    }
  }

  get patPath() {
    return path.join(this.dir, 'pat.json');
  }

  get showOpenDialogMock(): ShowOpenDialogMock {
    return { canceled: false, filePaths: [this.dir] };
  }

  readPat() {
    return JSON.parse(fs.readFileSync(this.patPath, 'utf8'));
  }

  readJson(fileName: string) {
    return JSON.parse(fs.readFileSync(path.join(this.dir, fileName), 'utf8'));
  }

  /** Path of the file that addLocalResult() writes for a datapoint */
  localResultPath(datapointID: string) {
    return path.join(this.dir, 'localResults', datapointID, 'result.txt');
  }

  /** Writes a stand-in for the results that a run downloads for a datapoint */
  addLocalResult(datapointID: string) {
    fs.mkdirSync(path.dirname(this.localResultPath(datapointID)), { recursive: true });
    fs.writeFileSync(this.localResultPath(datapointID), 'results of an earlier run');
  }

  hasLocalResult(datapointID: string) {
    return fs.existsSync(this.localResultPath(datapointID));
  }

  /** Files of the given extension in the project folder, such as the exported OSA zip */
  filesWithExtension(extension: string) {
    return fs.readdirSync(this.dir).filter(fileName => fileName.endsWith(`.${extension}`));
  }

  remove() {
    try {
      fs.rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {}
  }
}

/** The `inputs` of one measure argument in a pat.json object */
export const getPatArgumentInputs = (pat: any, measureName: string, argumentName: string) =>
  pat.measures.find((m: any) => m.name === measureName).arguments.find((a: any) => a.name === argumentName).inputs;
