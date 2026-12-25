// Использование: node scripts/remote.js <serve|build> <имя микрофронта | all>
const { spawnSync, spawn } = require('child_process')
const path = require('path')
const remoteApps = require('../config.remote-apps')

const [command, target] = process.argv.slice(2)
const names = target === 'all' ? Object.keys(remoteApps) : [target]

if (!['serve', 'build'].includes(command) || !names.every((name) => remoteApps[name])) {
  console.error(`Использование: node scripts/remote.js <serve|build> <${Object.keys(remoteApps).join('|')}|all>`)
  process.exit(1)
}

const cli = require.resolve('@vue/cli-service/bin/vue-cli-service.js')
const options = (name) => ({
  stdio: 'inherit',
  // PORT из окружения перебил бы порт микрофронта из конфигурации
  env: { ...process.env, PORT: '', REMOTE: name, VUE_CLI_SERVICE_CONFIG_PATH: path.resolve(__dirname, '../vue.remote.config.js') },
})

for (const name of names) {
  if (command === 'serve') {
    // Дев-серверы работают одновременно
    spawn(process.execPath, [cli, command], options(name))
  } else {
    const { status } = spawnSync(process.execPath, [cli, command], options(name))
    if (status !== 0) process.exit(status || 1)
  }
}
