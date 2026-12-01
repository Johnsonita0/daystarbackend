import { createServer } from 'node:http'
import { config, handleRequest } from './app.js'

createServer((request, response) => {
  void handleRequest(request, response)
}).listen(config.port, () => {
  console.log(`Daystar Connect API listening on port ${config.port}`)
})
