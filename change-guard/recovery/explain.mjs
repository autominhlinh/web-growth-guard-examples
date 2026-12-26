import fs from 'node:fs'
import {pathToFileURL} from 'node:url'

const advice = {
  AUTOMATION:'Review workflow permissions, pinned actions and any access to credentials before approval.',
  OUT_OF_SCOPE:'Split unrelated edits into a separate request or obtain explicit scope approval.',
  PROTECTED:'Keep protected work intact and ask the owner to review the change.',
  DELETION:'Check references and verify a recovery copy before removing this file.',
  DATA:'Confirm that the change belongs in source control and preserves existing data.',
  DEPENDENCY:'Inspect dependency and lockfile changes together. Check installation scripts.',
  ROUTE_SURFACE:'Compare rendered URLs, redirects and canonical links.',
  ROUTE_REMOVED:'Exercise the original URL and verify its replacement or redirect.',
  ROUTE_ADDED:'Test routing order, access controls and unexpected URL collisions.',
  TS_REQUIRED_ADDED:'Run the type checker on callers that omit the new field.',
  EXPORT_REMOVED:'Check imports in downstream packages and preserve compatibility.',
  TEST_CHANGED:'Verify that the assertion still detects the original regression.',
  CONFIG:'Check defaults and environment-specific behavior.',
  CHANGE_BUDGET:'Break up the change or confirm the larger review scope.',
  ANALYSIS_INCOMPLETE:'Inspect syntax and unsupported inputs manually before relying on this result.',
  CREDENTIAL_PATH:'Stop and inspect locally. Never paste file contents into the review.'
}

function adviceFor(code) {
  if (Object.hasOwn(advice,code)) return advice[code]
  if (/^(WP_|SHORTCODE_|POST_TYPE_|TAXONOMY_|MENU_)/.test(code)) return 'Check existing posts, callbacks and access controls in an isolated WordPress copy.'
  if (/^(TS_|COMPONENT_|PROP_|LINK_)/.test(code)) return 'Type-check consumers and render the affected screen with existing props.'
  if (/^(PHP_|FUNCTION_|FIELD_|API_|REQUIRED_)/.test(code)) return 'Run contract tests for existing callers and inputs.'
  return 'Review the affected behavior locally with the owner and run its regression checks.'
}
export function explain(report) {
  const {gate,findings,changed,schema} = report
  if (schema !== 3 || !['PASS','UNCHANGED','BLOCK','REVIEW'].includes(gate) ||
      !Number.isSafeInteger(changed) || changed < 0 || !Array.isArray(findings)) throw Error()
  for (const f of findings) {
    if (typeof f.code !== 'string' || !/^[A-Z][A-Z0-9_]{0,63}$/.test(f.code) ||
        !['REVIEW','BLOCK'].includes(f.severity) || !Number.isSafeInteger(f.count) || f.count < 1) throw Error()
  }
  const actual = findings.some(f=>f.severity==='BLOCK') ? 'BLOCK' :
    findings.length ? 'REVIEW' : changed ? 'PASS' : 'UNCHANGED'
  if (gate !== actual) throw Error()
  const lines = ['### AI Change Guard · '+gate,'',changed+' changed paths. Findings are aggregate counts.','']
  for (const level of ['BLOCK','REVIEW']) for (const f of findings) {
    if (f.severity === level) lines.push('- **'+level+'** · '+f.code+' × '+f.count+' · '+adviceFor(f.code))
  }
  if (!findings.length) lines.push('No policy findings. Run behavioral tests before approval.')
  return lines.join('\n')+'\n'
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { process.stdout.write(explain(JSON.parse(fs.readFileSync(process.argv[2],'utf8')))) }
  catch { console.error('Invalid Guard report. Review halted.'); process.exitCode = 2 }
}
