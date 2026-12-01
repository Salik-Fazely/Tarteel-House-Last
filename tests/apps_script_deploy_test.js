'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const deploy = require('../scripts/apps-script-deploy/deploy.js');

const REPO_ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(REPO_ROOT, 'apps-script/appsscript.json');
const WORKFLOW_PATH = path.join(REPO_ROOT, '.github/workflows/deploy-apps-script.yml');
const CI_WORKFLOW_PATH = path.join(REPO_ROOT, '.github/workflows/ci.yml');
const PACKAGE_PATH = path.join(REPO_ROOT, 'scripts/apps-script-deploy/package.json');
const LOCK_PATH = path.join(REPO_ROOT, 'scripts/apps-script-deploy/package-lock.json');

test('apps-script/appsscript.json declares required Europe/Madrid V8 Web App settings', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const validated = deploy.validateManifest(manifest);
  assert.deepEqual(validated, {
    timeZone: 'Europe/Madrid',
    runtimeVersion: 'V8',
    executeAs: 'USER_DEPLOYING',
    access: 'ANYONE_ANONYMOUS',
  });
  assert.equal(manifest.oauthScopes, undefined, 'omit oauthScopes so bound-project automatic scopes stay intact');

  assert.throws(() => deploy.validateManifest({ ...manifest, timeZone: 'UTC' }), /timeZone/);
  assert.throws(() => deploy.validateManifest({ ...manifest, webapp: { executeAs: 'USER_ACCESSING', access: 'ANYONE_ANONYMOUS' } }), /executeAs/);
  assert.throws(() => deploy.validateManifest({ ...manifest, webapp: { executeAs: 'USER_DEPLOYING', access: 'MYSELF' } }), /access/);
});

test('all three booking forms share the same live Apps Script deployment ID', () => {
  const info = deploy.extractSiteDeploymentIds(REPO_ROOT);
  assert.match(info.deploymentId, /^AKfycb[A-Za-z0-9_-]{20,}$/);
  assert.equal(Object.keys(info.byPage).length, 3);
  assert.equal(info.byPage['book-trial/index.html'], info.deploymentId);
  assert.equal(info.byPage['fa/book-trial/index.html'], info.deploymentId);
  assert.equal(info.byPage['tr/book-trial/index.html'], info.deploymentId);
});

test('stageAppsScriptProject copies only allowlisted Apps Script files and excludes docs/staff-ledger', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tarteel-stage-test-'));
  try {
    const stageDir = path.join(tmpDir, 'stage');
    const staged = deploy.stageAppsScriptProject({
      rootDir: REPO_ROOT,
      scriptId: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
      stageDir,
    });
    const actualFiles = fs.readdirSync(stageDir).sort();
    assert.deepEqual(actualFiles, ['.clasp.json', ...deploy.ALLOWED_PROJECT_FILES].sort());
    assert.equal(actualFiles.includes('README.md'), false);

    const claspJson = JSON.parse(fs.readFileSync(staged.projectFile, 'utf8'));
    assert.equal(claspJson.scriptId, '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789');
    assert.equal(claspJson.rootDir, '.');
    assert.deepEqual(claspJson.scriptExtensions, ['.gs']);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('validateClaspCredentialsJson accepts clasp v2/v3 refresh tokens and rejects missing tokens', () => {
  assert.ok(deploy.validateClaspCredentialsJson(JSON.stringify({
    tokens: { default: { access_token: 'a', refresh_token: '1//example-refresh' } },
  })));
  assert.ok(deploy.validateClaspCredentialsJson(JSON.stringify({
    token: { access_token: 'a', refresh_token: '1//example-v2-refresh' },
  })));
  assert.throws(() => deploy.validateClaspCredentialsJson(''), /empty/);
  assert.throws(() => deploy.validateClaspCredentialsJson('{invalid'), /valid JSON/);
  assert.throws(() => deploy.validateClaspCredentialsJson(JSON.stringify({ tokens: { default: {} } })), /refresh_token/);
});

test('runDeploy dry-run validates manifest, staging allowlist, and booking form alignment without invoking clasp', () => {
  let claspCalls = 0;
  const result = deploy.runDeploy({
    rootDir: REPO_ROOT,
    dryRun: true,
    sha: '4ef3764abcdef1234567890',
    refName: 'main',
    execClasp() {
      claspCalls += 1;
      throw new Error('clasp must not be called during dry-run');
    },
  });
  assert.equal(claspCalls, 0);
  assert.equal(result.ok, true);
  assert.equal(result.dryRun, true);
  assert.equal(result.deploymentMatchesBookingForms, true);
  assert.equal(result.description, 'Tarteel House automated deploy 4ef3764 (main)');
  assert.deepEqual(result.stagedFiles, deploy.ALLOWED_PROJECT_FILES);
});

test('runDeploy enforces booking-form deployment ID match, checks existing deployment, pushes, and redeploys in place', () => {
  const liveDeploymentId = deploy.extractSiteDeploymentIds(REPO_ROOT).deploymentId;
  const fakeScriptId = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  const fakeAuth = JSON.stringify({
    tokens: { default: { refresh_token: '1//synthetic-refresh-token' } },
  });

  // Mismatched deployment ID is refused by default so production URL cannot drift.
  assert.throws(() => deploy.runDeploy({
    rootDir: REPO_ROOT,
    scriptId: fakeScriptId,
    deploymentId: 'AKfycbDifferentDeploymentId1234567890abcdef',
    claspRcJson: fakeAuth,
    execClasp() { throw new Error('should not execute clasp'); },
  }), /does not match/);

  // Happy path: list-deployments -> push --force -> update-deployment <liveId>
  const calls = [];
  let observedAuthPath = '';
  let observedStageDir = '';
  const result = deploy.runDeploy({
    rootDir: REPO_ROOT,
    scriptId: fakeScriptId,
    deploymentId: liveDeploymentId,
    claspRcJson: fakeAuth,
    sha: '4ef3764abcdef1234567890',
    refName: 'main',
    execClasp(bin, args, cwd) {
      calls.push({ bin, args, cwd });
      observedAuthPath = args[1];
      observedStageDir = cwd;
      assert.equal(fs.existsSync(observedAuthPath), true, 'temp auth file exists during clasp run');
      if (args.includes('list-deployments')) {
        return JSON.stringify([
          { deploymentId: 'AKfycbHEAD', description: 'HEAD' },
          { deploymentId: liveDeploymentId, versionNumber: 10, description: 'v10' },
        ]);
      }
      if (args.includes('push')) {
        return JSON.stringify(deploy.ALLOWED_PROJECT_FILES);
      }
      if (args.includes('update-deployment')) {
        return JSON.stringify({
          deploymentId: liveDeploymentId,
          versionNumber: 11,
          description: 'Tarteel House automated deploy 4ef3764 (main)',
        });
      }
      throw new Error(`Unexpected clasp command: ${args.join(' ')}`);
    },
  });

  assert.equal(calls.length, 3);
  assert.equal(calls[0].args[4], 'list-deployments');
  assert.equal(calls[1].args[4], 'push');
  assert.equal(calls[1].args[5], '--force');
  assert.equal(calls[2].args[4], 'update-deployment');
  assert.equal(calls[2].args[5], liveDeploymentId);
  assert.equal(result.ok, true);
  assert.equal(result.previousVersionNumber, 10);
  assert.equal(result.versionNumber, 11);
  assert.equal(result.pushedCount, 7);

  // Temp credentials and staging directory must always be wiped after execution.
  assert.equal(fs.existsSync(observedAuthPath), false);
  assert.equal(fs.existsSync(observedStageDir), false);

  // Unknown deployment ID on target script refuses to push or create a new deployment.
  let pushAttempted = false;
  assert.throws(() => deploy.runDeploy({
    rootDir: REPO_ROOT,
    scriptId: fakeScriptId,
    deploymentId: liveDeploymentId,
    claspRcJson: fakeAuth,
    execClasp(_bin, args) {
      if (args.includes('list-deployments')) return JSON.stringify([{ deploymentId: 'AKfycbOther12345678901234567890' }]);
      pushAttempted = true;
      return '[]';
    },
  }), /not found in the target Apps Script project/);
  assert.equal(pushAttempted, false);
});

test('deploy workflow is isolated from ci.yml, pins action SHAs, locks clasp, and keeps secrets out of shell interpolation', () => {
  const workflow = fs.readFileSync(WORKFLOW_PATH, 'utf8');
  const ci = fs.readFileSync(CI_WORKFLOW_PATH, 'utf8');

  assert.equal(/CLASP_RC_JSON|APPS_SCRIPT_ID/.test(ci), false, 'ci.yml must never contain deploy secrets');
  assert.match(workflow, /permissions:\s*\n\s*contents:\s*read/);
  assert.match(workflow, /cancel-in-progress:\s*false/);
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40}/);
  assert.match(workflow, /npm ci --prefix scripts\/apps-script-deploy/);
  assert.equal(/echo\s+['"]?\$\{\{\s*secrets\./.test(workflow), false, 'never interpolate secrets directly into shell commands');

  const pkg = JSON.parse(fs.readFileSync(PACKAGE_PATH, 'utf8'));
  assert.match(pkg.dependencies['@google/clasp'], /^\d+\.\d+\.\d+$/, '@google/clasp must be exact-pinned');
  assert.equal(fs.existsSync(LOCK_PATH), true, 'package-lock.json must exist for deterministic npm ci');
});
