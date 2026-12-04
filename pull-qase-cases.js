#!/usr/bin/env node
/**
 * Pull test cases from Qase by test case ID and save them as CSV.
 *
 * Usage:
 *   QASE_API_TOKEN=xxx node pull-qase-cases.js --project DEMO --ids 1,2,3 [--out cases.csv]
 *
 * Env:
 *   QASE_API_TOKEN  Qase API token (required)
 *   QASE_PROJECT    Project code (optional, alternative to --project)
 *   QASE_BASE_URL   Defaults to https://api.qase.io/v1
 *
 * Requires Node 18+ (built-in fetch).
 */
const fs = require('fs');

const BASE_URL = process.env.QASE_BASE_URL || 'https://api.qase.io/v1';
const TOKEN = process.env.QASE_API_TOKEN;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
  }
  return args;
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function fetchCase(project, id) {
  const res = await fetch(`${BASE_URL}/case/${encodeURIComponent(project)}/${encodeURIComponent(id)}`, {
    headers: { Token: TOKEN, Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}: ${(await res.text()).slice(0, 200)}`);
  }
  const body = await res.json();
  if (!body.status || !body.result) throw new Error('Unexpected response: ' + JSON.stringify(body).slice(0, 200));
  return body.result;
}

function stepsToText(steps) {
  return (steps || [])
    .map((s, i) => {
      const parts = [`${s.position || i + 1}. ${s.action || ''}`];
      if (s.input_data) parts.push(`   Data: ${s.input_data}`);
      if (s.expected_result) parts.push(`   Expected: ${s.expected_result}`);
      return parts.join('\n');
    })
    .join('\n');
}

const COLUMNS = [
  'id', 'title', 'status', 'severity', 'priority', 'type', 'behavior', 'automation',
  'description', 'preconditions', 'postconditions', 'steps', 'tags', 'created', 'updated',
];

function toRow(c) {
  return [
    c.id, c.title, c.status, c.severity, c.priority, c.type, c.behavior, c.automation,
    c.description, c.preconditions, c.postconditions, stepsToText(c.steps),
    (c.tags || []).map((t) => t.title || t).join('; '), c.created, c.updated,
  ];
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const project = args.project || process.env.QASE_PROJECT;
  const ids = (args.ids || '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = args.out || 'qase-cases.csv';

  if (!TOKEN) throw new Error('Set QASE_API_TOKEN in the environment.');
  if (!project) throw new Error('Provide --project <CODE> or set QASE_PROJECT.');
  if (!ids.length) throw new Error('Provide --ids 1,2,3');

  const rows = [COLUMNS];
  let failed = 0;
  for (const id of ids) {
    try {
      rows.push(toRow(await fetchCase(project, id)));
      console.log(`OK    ${project}-${id}`);
    } catch (e) {
      failed++;
      console.error(`FAIL  ${project}-${id}: ${e.message}`);
    }
  }

  fs.writeFileSync(out, rows.map((r) => r.map(csvEscape).join(',')).join('\n') + '\n');
  console.log(`Saved ${rows.length - 1} of ${ids.length} cases to ${out}`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
