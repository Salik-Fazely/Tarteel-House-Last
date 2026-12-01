#!/usr/bin/env bash
# One-time owner setup: authorize @google/clasp on your machine and store the
# 3 required GitHub Actions secrets for automated Apps Script deployments.
#
# Never commits credentials or .clasp.json to Git.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
CLASP_BIN="${SCRIPT_DIR}/node_modules/.bin/clasp"

echo "=== Tarteel House — One-Time Automated Apps Script Deploy Setup ==="
echo

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (v20+) is required." >&2
  exit 1
fi
if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI (gh) is required. Install via: brew install gh" >&2
  exit 1
fi
if ! gh auth status >/dev/null 2>&1; then
  echo "Error: Please log in to GitHub CLI first: gh auth login" >&2
  exit 1
fi

if [ ! -x "${CLASP_BIN}" ]; then
  echo "Installing locked @google/clasp..."
  npm ci --prefix "${SCRIPT_DIR}"
fi

# Auto-detect live Web App Deployment ID from the 3 booking forms.
DEPLOYMENT_ID="$(node -e 'const { extractSiteDeploymentIds } = require(process.argv[1]); console.log(extractSiteDeploymentIds(process.argv[2]).deploymentId);' "${SCRIPT_DIR}/deploy.js" "${REPO_ROOT}")"
echo "Detected live Web App Deployment ID from booking forms:"
echo "  ${DEPLOYMENT_ID}"
echo

echo "Step 1 of 4 — Ensure Google Apps Script API is enabled:"
echo "  Open https://script.google.com/home/usersettings"
echo "  Make sure 'Google Apps Script API' is switched ON for hello@tarteelhouse.com."
read -r -p "Press Enter once Google Apps Script API is ON... "
echo

echo "Step 2 of 4 — Sign in to Google Apps Script (clasp login):"
echo "  Your browser will open. Sign in with the owner account (hello@tarteelhouse.com)."
"${CLASP_BIN}" login
echo

CLASPRC_PATH="${HOME}/.clasprc.json"
if [ ! -f "${CLASPRC_PATH}" ]; then
  echo "Error: Expected ${CLASPRC_PATH} after clasp login, but it was not found." >&2
  exit 1
fi

echo "Step 3 of 4 — Enter your Apps Script Project Script ID:"
echo "  In your live Bookings Sheet: Extensions -> Apps Script -> Project Settings (gear icon) -> Script ID."
read -r -p "Paste Script ID: " SCRIPT_ID
SCRIPT_ID="$(echo "${SCRIPT_ID}" | tr -d '[:space:]')"
if [ -z "${SCRIPT_ID}" ]; then
  echo "Error: Script ID cannot be empty." >&2
  exit 1
fi

echo "Verifying Script ID owns the live Web App Deployment ID..."
VERIFY_DIR="$(mktemp -d)"
trap 'rm -rf "${VERIFY_DIR}"' EXIT
printf '{"scriptId":"%s","rootDir":"."}\n' "${SCRIPT_ID}" > "${VERIFY_DIR}/.clasp.json"

DEPLOYMENTS_JSON="$("${CLASP_BIN}" -A "${CLASPRC_PATH}" -P "${VERIFY_DIR}/.clasp.json" list-deployments --json)"
node -e '
  const list = JSON.parse(process.argv[1]);
  const target = process.argv[2];
  const match = Array.isArray(list) && list.find(d => d && d.deploymentId === target);
  if (!match) {
    console.error("Error: Deployment ID " + target + " was not found on this Script ID.");
    console.error("Available deployments:", (list || []).map(d => d.deploymentId + " @" + (d.versionNumber || "HEAD")).join(", "));
    process.exit(1);
  }
  console.log("Verified! Current live deployment version: @" + (match.versionNumber || "HEAD"));
' "${DEPLOYMENTS_JSON}" "${DEPLOYMENT_ID}"
echo

echo "Step 4 of 4 — Saving 3 repository secrets to GitHub Actions..."
gh secret set CLASP_RC_JSON < "${CLASPRC_PATH}"
printf '%s' "${SCRIPT_ID}" | gh secret set APPS_SCRIPT_ID
printf '%s' "${DEPLOYMENT_ID}" | gh secret set APPS_SCRIPT_DEPLOYMENT_ID
echo "Saved CLASP_RC_JSON, APPS_SCRIPT_ID, and APPS_SCRIPT_DEPLOYMENT_ID."
echo

read -r -p "Trigger an immediate automated Apps Script deploy now? [Y/n]: " TRIGGER_NOW
if [[ -z "${TRIGGER_NOW}" || "${TRIGGER_NOW}" =~ ^[Yy]$ ]]; then
  gh workflow run deploy-apps-script.yml --ref main
  echo "Triggered Deploy Apps Script workflow on main! Watch progress with:"
  echo "  gh run list --workflow=deploy-apps-script.yml --limit 3"
else
  echo "Setup complete. Future merges to main touching apps-script/ will deploy automatically,"
  echo "or trigger manually anytime via: gh workflow run deploy-apps-script.yml --ref main"
fi
