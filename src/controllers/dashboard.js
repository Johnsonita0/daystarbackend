import { getDashboard } from '../services/businesses.js'
import { sendPublicJson } from '../utils/http.js'

export async function getMemberDashboard(response) {
  sendPublicJson(response, 200, { data: await getDashboard() }, 60)
}
