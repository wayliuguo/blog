module.exports = {
  apps: [
    {
      name: 'nest-api',
      script: './dist/main.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        APP_PORT: process.env.APP_PORT || 3000,
      },
    },
  ],
};
