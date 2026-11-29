/**
 * PM2 部署配置 —— 配套文章：部署与运维/PM2/PM2 进程管理
 *
 * 用法：
 *   pm2 start ecosystem.config.js         # 按 env 段启动（development）
 *   pm2 start ecosystem.config.js --env production   # 按 env_production 段启动
 *   pm2 logs collab-server                # 看日志
 *   pm2 delete collab-server              # 移除
 */
module.exports = {
    apps: [
        {
            name: 'collab-server',
            script: './dist/main.js', // 编译产物入口（先 npm run build）
            autorestart: true, // 崩溃自动拉起
            exec_mode: 'fork', // Windows/Docker 用 fork；裸机 Linux 多核可换 cluster
            instances: 1,
            watch: false,
            max_memory_restart: '512M', // 内存超限自动重启（演示用小阈值）
            env: {
                NODE_ENV: 'development',
                PORT: 3100
            },
            env_production: {
                NODE_ENV: 'production',
                PORT: 3100
            },
            out_file: './logs/pm2-out.log',
            error_file: './logs/pm2-error.log',
            merge_logs: true,
            time: true // 日志行首加时间戳
        }
    ]
}
