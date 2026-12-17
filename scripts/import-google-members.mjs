import fs from 'node:fs'
import { importGoogleSheetMembers } from '../src/services/member-sheet-import.js'

const result = await importGoogleSheetMembers({ dryRun: false })
const dir = 'C:/Users/AG AfahaEKET/.copilot/session-state/196043b1-ad1a-4deb-92fc-ad9ac23676f2/files'
fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(`${dir}/daystar-member-import-report.json`, JSON.stringify(result, null, 2))

const escapeCsv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
const csvRows = [
  ['displayName', 'email', 'phone', 'temporaryPassword', 'departments'],
  ...result.report
    .filter((row) => row.status === 'created')
    .map((row) => [row.name, row.email, row.phone, row.temporaryPassword, row.departments.join(' | ')]),
]
fs.writeFileSync(
  `${dir}/daystar-member-temporary-passwords.csv`,
  csvRows.map((row) => row.map(escapeCsv).join(',')).join('\r\n'),
  'utf8',
)

console.log(JSON.stringify({
  total: result.total,
  createdCount: result.createdCount,
  existingCount: result.existingCount,
  reportPath: `${dir}/daystar-member-import-report.json`,
  credentialsPath: `${dir}/daystar-member-temporary-passwords.csv`,
}, null, 2))
