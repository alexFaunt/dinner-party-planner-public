// Opens a file in the default browser. Used by "npm run tour".
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const file = resolve(process.argv[2] ?? '')
if (!existsSync(file)) {
  console.error(`Cannot find ${process.argv[2]}`)
  process.exit(1)
}
const openers = { darwin: ['open', [file]], win32: ['cmd', ['/c', 'start', '', file]] }
const [command, args] = openers[process.platform] ?? ['xdg-open', [file]]
spawn(command, args, { stdio: 'ignore', detached: true }).unref()
console.log(`Opened ${file}`)
