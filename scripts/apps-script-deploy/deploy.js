'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO_ROOT = path.resolve(__dirname, '../..');
const APPS_SCRIPT_DIR = path.join(REPO_ROOT, 'apps-script');
const DEFAULT_CLASP_BIN = path.join(
  __dirname,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'clasp.cmd' : 'clasp'
);

// Explicit allowlist: never upload README.md, tests, or staff-ledger/.
const ALLOWED_PROJECT_FILES = Object.freeze([
  'appsscript.json',
  'Code.gs',
  'AbuseProtection.gs',
  'NotificationRecovery.gs',
  'ParentConfirmation.gs',
  'CrmOperations.gs',
  'LeadDigest.gs',
]);

const BOOKING_FORM_PATHS = Object.freeze([
  'book-trial/index.html',
  'fa/book-trial/index.html',
  'tr/book-trial/index.html',
]);

const EXPECTED_MANIFEST = Object.freeze({
  timeZone: 'Europe/Madrid',
  runtimeVersion: 'V8',
  webappExecuteAs: 'USER_DEPLOYING',
  webappAccess: 'ANYONE_ANONYMOUS',
});

const ACTION_PATTERN = /<form\b[^>]*\bid=["']trial-form["'][^>]*\baction=["'](https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]+)\/exec)["']/i;
const SCRIPT_ID_PATTERN = /^[A-Za-z0-9_-]{20,120}$/;
const DEPLOYMENT_ID_PATTERN = /^AKfycb[A-Za-z0-9_-]{20,200}$/;

function validateManifest(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('apps-script/appsscript.json must be a JSON object.');
  }
  if (manifest.timeZone !== EXPECTED_MANIFEST.timeZone) {
    throw new Error(`appsscript.json timeZone must be "${EXPECTED_MANIFEST.timeZone}".`);
  }
  if (manifest.runtimeVersion !== EXPECTED_MANIFEST.runtimeVersion) {
    throw new Error(`appsscript.json runtimeVersion must be "${EXPECTED_MANIFEST.runtimeVersion}".`);
  }
  if (!manifest.webapp || typeof manifest.webapp !== 'object') {
    throw new Error('appsscript.json must declare a webapp configuration block.');
  }
  if (manifest.webapp.executeAs !== EXPECTED_MANIFEST.webappExecuteAs) {
    throw new Error(`appsscript.json webapp.executeAs must be "${EXPECTED_MANIFEST.webappExecuteAs}".`);
  }
  if (manifest.webapp.access !== EXPECTED_MANIFEST.webappAccess) {
    throw new Error(`appsscript.json webapp.access must be "${EXPECTED_MANIFEST.webappAccess}".`);
  }
  return {
    timeZone: manifest.timeZone,
    runtimeVersion: manifest.runtimeVersion,
    executeAs: manifest.webapp.executeAs,
    access: manifest.webapp.access,
  };
}

function extractSiteDeploymentIds(rootDir = REPO_ROOT) {
  const byPage = {};
  const uniqueIds = new Set();

  for (const relPath of BOOKING_FORM_PATHS) {
    const fullPath = path.join(rootDir, relPath);
    const html = fs.readFileSync(fullPath, 'utf8');
    const match = html.match(ACTION_PATTERN);
    if (!match) {
      throw new Error(`Could not find Apps Script /exec form action in ${relPath}.`);
    }
    byPage[relPath] = match[2];
    uniqueIds.add(match[2]);
  }

  if (uniqueIds.size !== 1) {
    throw new Error(
      `Booking forms disagree on Apps Script deployment ID: ${JSON.stringify(byPage)}`
    );
  }

  return {
    deploymentId: Array.from(uniqueIds)[0],
    byPage,
  };
}

function validateClaspCredentialsJson(raw) {
  const text = String(raw || '').trim();
  if (!text) {
    throw new Error('CLASP_RC_JSON is empty.');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error('CLASP_RC_JSON is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('CLASP_RC_JSON must be a JSON object.');
  }
  const hasV3Refresh = Boolean(
    parsed.tokens &&
    typeof parsed.tokens === 'object' &&
    Object.values(parsed.tokens).some(
      entry => entry && typeof entry === 'object' && typeof entry.refresh_token === 'string' && entry.refresh_token.trim()
    )
  );
  const hasV2Refresh = Boolean(
    parsed.token &&
    typeof parsed.token === 'object' &&
    typeof parsed.token.refresh_token === 'string' &&
    parsed.token.refresh_token.trim()
  );
  if (!hasV3Refresh && !hasV2Refresh) {
    throw new Error('CLASP_RC_JSON is missing an OAuth refresh_token. Re-run `clasp login` and update the secret.');
  }
  return parsed;
}

function stageAppsScriptProject({ rootDir = REPO_ROOT, scriptId, stageDir }) {
  const sourceDir = path.join(rootDir, 'apps-script');
  const presentGsFiles = fs
    .readdirSync(sourceDir)
    .filter(name => name.endsWith('.gs'))
    .sort();
  const allowedGsFiles = ALLOWED_PROJECT_FILES.filter(name => name.endsWith('.gs')).sort();

  if (JSON.stringify(presentGsFiles) !== JSON.stringify(allowedGsFiles)) {
    throw new Error(
      `apps-script/*.gs inventory mismatch. Found [${presentGsFiles.join(', ')}]; allowlist has [${allowedGsFiles.join(', ')}]. Update ALLOWED_PROJECT_FILES deliberately before deploying.`
    );
  }

  const manifestRaw = fs.readFileSync(path.join(sourceDir, 'appsscript.json'), 'utf8');
  const manifestSummary = validateManifest(JSON.parse(manifestRaw));

  fs.mkdirSync(stageDir, { recursive: true, mode: 0o700 });
  for (const filename of ALLOWED_PROJECT_FILES) {
    const src = path.join(sourceDir, filename);
    if (!fs.existsSync(src)) {
      throw new Error(`Required Apps Script file missing: apps-script/${filename}`);
    }
    fs.copyFileSync(src, path.join(stageDir, filename));
  }

  const claspConfig = {
    scriptId: scriptId || 'DRY_RUN_PLACEHOLDER_SCRIPT_ID',
    rootDir: '.',
    scriptExtensions: ['.gs'],
  };
  const projectFile = path.join(stageDir, '.clasp.json');
  fs.writeFileSync(projectFile, `${JSON.stringify(claspConfig, null, 2)}\n`, { mode: 0o600 });

  return {
    stageDir,
    projectFile,
    stagedFiles: ALLOWED_PROJECT_FILES.slice(),
    manifest: manifestSummary,
  };
}

function buildDescription({ sha = '', refName = 'main', customDescription = '' } = {}) {
  const custom = String(customDescription || '').trim();
  if (custom) return custom.slice(0, 200);
  const shortSha = String(sha || '').trim().slice(0, 7) || 'manual';
  const ref = String(refName || 'main').trim() || 'main';
  return `Tarteel House automated deploy ${shortSha} (${ref})`.slice(0, 200);
}

function parseJsonOutput(rawOutput, label) {
  const text = String(rawOutput || '').trim();
  if (!text) {
    throw new Error(`clasp ${label} returned empty output.`);
  }
  const start = text.search(/[\[{]/);
  const candidate = start >= 0 ? text.slice(start) : text;
  try {
    return JSON.parse(candidate);
  } catch (error) {
    throw new Error(`clasp ${label} returned non-JSON output.`);
  }
}

function defaultExecClasp(claspBin, args, cwd) {
  return execFileSync(claspBin, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function runDeploy({
  rootDir = REPO_ROOT,
  claspBin = DEFAULT_CLASP_BIN,
  execClasp = defaultExecClasp,
  dryRun = false,
  allowDeploymentMismatch = false,
  scriptId = '',
  deploymentId = '',
  claspRcJson = '',
  sha = '',
  refName = 'main',
  customDescription = '',
} = {}) {
  const siteInfo = extractSiteDeploymentIds(rootDir);
  const cleanScriptId = String(scriptId || '').trim();
  const cleanDeploymentId = String(deploymentId || '').trim();
  const description = buildDescription({ sha, refName, customDescription });

  const effectiveDeploymentId = cleanDeploymentId || (dryRun ? siteInfo.deploymentId : '');
  const deploymentMatchesBookingForms = effectiveDeploymentId === siteInfo.deploymentId;

  if (!dryRun) {
    if (!SCRIPT_ID_PATTERN.test(cleanScriptId)) {
      throw new Error('APPS_SCRIPT_ID is missing or has an unexpected format.');
    }
    if (!DEPLOYMENT_ID_PATTERN.test(cleanDeploymentId)) {
      throw new Error('APPS_SCRIPT_DEPLOYMENT_ID is missing or has an unexpected format.');
    }
    if (!deploymentMatchesBookingForms && !allowDeploymentMismatch) {
      throw new Error(
        'APPS_SCRIPT_DEPLOYMENT_ID does not match the live /exec action in book-trial/index.html, fa/book-trial/index.html, and tr/book-trial/index.html. Refusing to deploy unless allow_deployment_mismatch is enabled.'
      );
    }
    validateClaspCredentialsJson(claspRcJson);
  } else if (cleanDeploymentId && !deploymentMatchesBookingForms && !allowDeploymentMismatch) {
    throw new Error(
      'APPS_SCRIPT_DEPLOYMENT_ID does not match the live /exec action in book-trial pages.'
    );
  }

  const tempBase = fs.mkdtempSync(path.join(os.tmpdir(), 'tarteel-apps-script-deploy-'));
  const stageDir = path.join(tempBase, 'project');
  const authFile = path.join(tempBase, '.clasprc.json');

  try {
    const staged = stageAppsScriptProject({
      rootDir,
      scriptId: cleanScriptId || 'DRY_RUN_PLACEHOLDER_SCRIPT_ID',
      stageDir,
    });

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        stagedFiles: staged.stagedFiles,
        manifest: staged.manifest,
        description,
        deploymentMatchesBookingForms,
        versionNumber: null,
      };
    }

    fs.writeFileSync(authFile, `${String(claspRcJson).trim()}\n`, { mode: 0o600 });

    const baseArgs = ['-A', authFile, '-P', staged.projectFile];

    const listOutput = execClasp(claspBin, [...baseArgs, 'list-deployments', '--json'], stageDir);
    const deployments = parseJsonOutput(listOutput, 'list-deployments');
    if (!Array.isArray(deployments)) {
      throw new Error('clasp list-deployments did not return an array.');
    }
    const existingDeployment = deployments.find(item => item && item.deploymentId === cleanDeploymentId);
    if (!existingDeployment) {
      throw new Error(
        'Configured APPS_SCRIPT_DEPLOYMENT_ID was not found in the target Apps Script project. Refusing to create a new deployment URL.'
      );
    }

    const pushOutput = execClasp(claspBin, [...baseArgs, 'push', '--force', '--json'], stageDir);
    const pushedFiles = parseJsonOutput(pushOutput, 'push');

    const deployOutput = execClasp(
      claspBin,
      [...baseArgs, 'update-deployment', cleanDeploymentId, '-d', description, '--json'],
      stageDir
    );
    const updated = parseJsonOutput(deployOutput, 'update-deployment');

    return {
      ok: true,
      dryRun: false,
      stagedFiles: staged.stagedFiles,
      pushedCount: Array.isArray(pushedFiles) ? pushedFiles.length : staged.stagedFiles.length,
      manifest: staged.manifest,
      description,
      deploymentMatchesBookingForms,
      previousVersionNumber: existingDeployment.versionNumber ?? null,
      versionNumber: updated && updated.versionNumber != null ? updated.versionNumber : null,
    };
  } finally {
    fs.rmSync(tempBase, { recursive: true, force: true });
  }
}

function parseCliArgs(argv) {
  const options = {
    dryRun: false,
    allowDeploymentMismatch: false,
    customDescription: process.env.DEPLOY_DESCRIPTION || '',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--allow-deployment-mismatch') {
      options.allowDeploymentMismatch = true;
    } else if (arg === '--description' && argv[i + 1]) {
      options.customDescription = argv[i + 1];
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

if (require.main === module) {
  try {
    const cli = parseCliArgs(process.argv.slice(2));
    const result = runDeploy({
      dryRun: cli.dryRun || process.env.DRY_RUN === 'true',
      allowDeploymentMismatch:
        cli.allowDeploymentMismatch || process.env.ALLOW_DEPLOYMENT_MISMATCH === 'true',
      scriptId: process.env.APPS_SCRIPT_ID || '',
      deploymentId: process.env.APPS_SCRIPT_DEPLOYMENT_ID || '',
      claspRcJson: process.env.CLASP_RC_JSON || '',
      sha: process.env.GITHUB_SHA || '',
      refName: process.env.GITHUB_REF_NAME || 'main',
      customDescription: cli.customDescription,
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    // Print concise message only; never dump environment variables or raw stderr that could echo tokens.
    console.error(`Apps Script deploy failed: ${error && error.message ? error.message : String(error)}`);
    process.exit(1);
  }
}

module.exports = {
  ALLOWED_PROJECT_FILES,
  BOOKING_FORM_PATHS,
  EXPECTED_MANIFEST,
  buildDescription,
  extractSiteDeploymentIds,
  parseJsonOutput,
  runDeploy,
  stageAppsScriptProject,
  validateClaspCredentialsJson,
  validateManifest,
};
