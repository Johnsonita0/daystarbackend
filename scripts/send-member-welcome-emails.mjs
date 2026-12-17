import fs from 'node:fs'

const reportPath = 'C:/Users/AG AfahaEKET/.copilot/session-state/196043b1-ad1a-4deb-92fc-ad9ac23676f2/files/daystar-member-import-report.json'
const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
const records = report.report
  .filter((row) => row.status === 'created')
  .map((row) => ({ name: row.name, email: row.email, temporaryPassword: row.temporaryPassword }))

const response = await fetch('https://daystarbackend.vercel.app/api/v1/admin/members/send-welcome-credentials', {
  method: 'POST',
  headers: {
    authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    'content-type': 'application/json',
  },
  body: JSON.stringify({ records }),
})
const body = await response.json()
if (!response.ok) {
  console.error(JSON.stringify(body, null, 2))
  process.exit(1)
}
console.log(JSON.stringify(body.data, null, 2))
