// Sets up a fresh clone: installs packages and the test browser, then checks the Cloudflare login.
// Plain JavaScript with no packages, because it runs before anything is installed.
import { spawnSync } from 'node:child_process'

const NODE_NEEDED = 24

function run(label, command, args) {
  console.log(`\n== ${label}`)
  const result = spawnSync(command, args, { stdio: 'inherit', shell: process.platform === 'win32' })
  return result.status === 0
}

const missing = []
const nodeMajor = Number(process.versions.node.split('.')[0])
if (nodeMajor < NODE_NEEDED)
  missing.push(`Node ${NODE_NEEDED} or newer (you have ${process.versions.node}). The scripts are TypeScript run by Node itself.`)

if (!run('Installing packages', 'npm', ['install']))
  missing.push('Packages: "npm install" failed. Fix the error above and run "npm run init" again.')
if (!run('Installing the test browser', 'npx', ['playwright', 'install', 'chromium'])) {
  missing.push('Test browser: "npx playwright install chromium" failed. Only "npm run test:e2e" and "npm run check" need it.')
}
if (!run('Writing the worker types', 'npm', ['run', 'types'])) missing.push('Types: "npm run types" failed.')

console.log('\n== Checking the Cloudflare login')
const whoami = spawnSync('npx', ['cf', 'auth', 'whoami'], { encoding: 'utf8', shell: process.platform === 'win32' })
const loggedIn =
  whoami.status === 0 && !/"authenticated":\s*false|not authenticated|not logged in/i.test(`${whoami.stdout}${whoami.stderr}`)
if (!loggedIn) {
  missing.push(
    'Cloudflare login: run "npx cf auth login". It is needed for "npm run dev" (real Workers AI) and "npm run deploy". A free account is enough.',
  )
}

console.log('\n== Result')
if (missing.length === 0) {
  console.log(
    'Everything is ready.\n  npm run dev           the app with real Workers AI\n  npm run dev:recorded  the app with saved model answers (no account needed)\n  npm run check         type check, lint and every test',
  )
} else {
  console.log('Still missing:')
  for (const item of missing) console.log(`  - ${item}`)
  console.log(
    '\nWithout a Cloudflare account you can still run:\n  npm run dev:recorded  the app with saved model answers\n  npm run check         type check, lint and every test',
  )
  process.exitCode = 1
}
