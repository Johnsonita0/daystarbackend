import { getDashboard } from '../services/businesses.js'
import { sendJson } from '../utils/http.js'

export async function getMemberDashboard(response) {
  sendJson(response, 200, { data: await getDashboard() })
}
