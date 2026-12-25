// Сборка одного микрофронта. Запускается через scripts/remote.js, имя берётся из REMOTE
const { defineConfig } = require('@vue/cli-service')
const path = require('path')
const { ModuleFederationPlugin } = require('webpack').container
const remoteApps = require('./config.remote-apps')

const name = process.env.REMOTE
const app = remoteApps[name]
if (!app) throw new Error(`Неизвестный микрофронт: ${name}. Есть: ${Object.keys(remoteApps).join(', ')}`)

module.exports = defineConfig({
  outputDir: path.resolve(__dirname, `./dist/remotes/${name}`),
  // Чанки грузятся с того адреса, где лежит remoteEntry.js
  publicPath: 'auto',
  devServer: {
    port: app.port,
    headers: { 'Access-Control-Allow-Origin': '*' },
  },
  pages: {
    index: { entry: './src/remote-entry.ts' },
  },
  configureWebpack: {
    optimization: { splitChunks: false, runtimeChunk: false },
    plugins: [
      new ModuleFederationPlugin({
        name,
        filename: 'remoteEntry.js',
        exposes: { [app.expose]: app.page },
        // Единственные экземпляры приходят из хоста
        shared: {
          vue: { singleton: true },
          'vue-router': { singleton: true },
          pinia: { singleton: true },
        },
      }),
    ],
  },
  transpileDependencies: false,
})
