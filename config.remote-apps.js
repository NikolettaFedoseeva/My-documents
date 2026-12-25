// Микрофронты платформы: каждый собирается из страницы хоста и выкладывается отдельно
module.exports = {
  lern_landing: { port: 2061, expose: './LandingPage', page: './src/pages/landing/index.ts' },
  lern_auth: { port: 2062, expose: './AuthPage', page: './src/pages/auth/index.ts' },
  lern_cabinet: { port: 2063, expose: './CabinetPage', page: './src/pages/cabinet/index.ts' },
  lern_admin: { port: 2064, expose: './AdminPage', page: './src/pages/admin/index.ts' },
}
