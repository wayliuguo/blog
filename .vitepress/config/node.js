export default [
    {
        text: '运行环境',
        collapsed: false,
        items: [
            { text: 'Node.js 是什么', link: '/node/运行环境/Node.js 是什么' },
            { text: '模块系统与包管理', link: '/node/运行环境/模块系统与包管理' },
            { text: '事件循环：六个阶段与微任务', link: '/node/运行环境/事件循环：六个阶段与微任务' },
            { text: '异步编程与事件驱动', link: '/node/运行环境/异步编程与事件驱动' },
            { text: 'Buffer 与 Stream', link: '/node/运行环境/Buffer 与 Stream' },
            { text: '进程线程与优雅退出', link: '/node/运行环境/进程线程与优雅退出' },
            { text: '环境变量与常用内置模块', link: '/node/运行环境/环境变量与常用内置模块' },
            { text: 'VSCode 调试 Node', link: '/node/运行环境/VSCode 调试 Node' }
        ]
    },
    {
        text: '网络底层',
        collapsed: false,
        items: [
            { text: 'TCP 与 Socket 编程', link: '/node/网络编程与实时通信/TCP 与 Socket 编程' },
            { text: 'HTTP 与 HTTPS 深入', link: '/node/网络编程与实时通信/HTTP 与 HTTPS 深入' },
            { text: 'WebSocket 与 SSE 实时通信', link: '/node/网络编程与实时通信/WebSocket 与 SSE 实时通信' }
        ]
    },
    {
        text: '数据与缓存',
        collapsed: false,
        items: [
            {
                text: 'MySQL',
                collapsed: false,
                items: [
                    { text: 'MySQL 基础', link: '/node/mysql/MySQL 基础' },
                    { text: 'MySQL 进阶', link: '/node/mysql/MySQL 进阶' },
                    { text: 'MySQL 操作', link: '/node/mysql/MySQL 操作' }
                ]
            },
            {
                text: 'MongoDB',
                collapsed: false,
                items: [
                    { text: 'MongoDB 基础', link: '/node/mongodb/MongoDB 基础' },
                    { text: 'MongoDB 操作', link: '/node/mongodb/MongoDB 操作' }
                ]
            },
            {
                text: 'Redis',
                collapsed: false,
                items: [
                    { text: 'Redis 基础', link: '/node/Redis/Redis 基础' },
                    { text: 'Redis 操作', link: '/node/Redis/Redis 操作' }
                ]
            }
        ]
    },
    {
        text: '后端框架',
        collapsed: false,
        items: [
            {
                text: 'Express',
                collapsed: false,
                items: [
                    { text: 'Express 基础', link: '/node/Express/Express 基础' },
                    { text: 'Express 原理', link: '/node/Express/Express 原理' }
                ]
            },
            {
                text: 'Koa',
                collapsed: false,
                items: [
                    { text: 'Koa 基础', link: '/node/Koa/Koa 基础' },
                    { text: 'Koa 原理', link: '/node/Koa/Koa 原理' }
                ]
            },
            {
                text: 'NestJS',
                collapsed: false,
                items: [
                    {
                        text: '基础知识',
                        collapsed: false,
                        items: [
                            { text: '总纲与运行过程', link: '/node/NestJS%20基础知识/总纲' },
                            { text: '装饰器体系', link: '/node/NestJS%20基础知识/装饰器体系' },
                            { text: '模块与提供器', link: '/node/NestJS%20基础知识/模块与提供器' },
                            { text: 'IoC 与依赖注入', link: '/node/NestJS%20基础知识/IOC 与依赖注入' },
                            { text: '请求处理链', link: '/node/NestJS%20基础知识/请求处理链' },
                            { text: '数据校验与转换', link: '/node/NestJS%20基础知识/数据校验与转换' },
                            { text: '统一响应与异常体系', link: '/node/NestJS%20基础知识/统一响应与异常体系' },
                            { text: '配置与生命周期', link: '/node/NestJS%20基础知识/配置与生命周期' }
                        ]
                    },
                    {
                        text: '专题',
                        collapsed: false,
                        items: [
                            { text: '总纲', link: '/node/NestJS%20专题/总纲' },
                            { text: '数据库', link: '/node/NestJS%20专题/数据库' },
                            { text: 'Redis', link: '/node/NestJS%20专题/Redis' },
                            { text: '缓存', link: '/node/NestJS%20专题/缓存' },
                            { text: '限流', link: '/node/NestJS%20专题/限流' },
                            { text: 'WebSocket', link: '/node/NestJS%20专题/WebSocket' },
                            {
                                text: '微服务',
                                collapsed: false,
                                items: [
                                    { text: '概述', link: '/node/NestJS%20专题/微服务' },
                                    { text: 'TCP', link: '/node/NestJS%20专题/TCP' },
                                    { text: 'gRPC', link: '/node/NestJS%20专题/gRPC' },
                                    { text: 'RabbitMQ', link: '/node/NestJS%20专题/RabbitMQ' },
                                    { text: 'Kafka', link: '/node/NestJS%20专题/Kafka' },
                                    { text: 'BullMQ', link: '/node/NestJS%20专题/BullMQ' }
                                ]
                            },
                            { text: '任务调度', link: '/node/NestJS%20专题/任务调度' },
                            { text: '安全', link: '/node/NestJS%20专题/安全' },
                            { text: '认证', link: '/node/NestJS%20专题/认证' },
                            { text: '权限', link: '/node/NestJS%20专题/权限' }
                        ]
                    },
                    {
                        text: '原理',
                        collapsed: false,
                        items: [
                            { text: 'IoC 与依赖注入原理', link: '/node/NestJS%20原理/IoC%20与依赖注入原理' },
                            { text: 'NestJS 源码分析', link: '/node/NestJS%20原理/NestJS%20源码分析' }
                        ]
                    }
                ]
            }
        ]
    },
    {
        text: '项目实践',
        collapsed: false,
        items: [
            {
                text: '访客预约门禁系统（NestJS 全栈单项目）',
                collapsed: false,
                items: [
                    { text: '01 项目总览与表设计', link: '/node/项目实践/01 项目总览与表设计' },
                    { text: '02 认证与 RBAC 数据权限', link: '/node/项目实践/02 认证与 RBAC 数据权限' },
                    { text: '03 访客预约与审批流', link: '/node/项目实践/03 访客预约与审批流' },
                    { text: '04 核销：临时二维码与扫码', link: '/node/项目实践/04 核销：临时二维码与扫码' },
                    { text: '05 定时任务：失效、提醒与归档', link: '/node/项目实践/05 定时任务：失效、提醒与归档' },
                    { text: '06 消息队列：Bull 异步化', link: '/node/项目实践/06 消息队列：Bull 异步化' },
                    { text: '07 WebSocket 推送与接口限流', link: '/node/项目实践/07 WebSocket 推送与接口限流' },
                    { text: '08 微服务拆分与收尾', link: '/node/项目实践/08 微服务拆分与收尾' }
                ]
            }
        ]
    },
    {
        text: '部署与运维',
        collapsed: true,
        items: [
            {
                text: '通用基础',
                collapsed: true,
                items: [
                    { text: '环境管理与配置', link: '/node/部署与运维/环境管理与配置' },
                    { text: '日志体系', link: '/node/部署与运维/日志体系' },
                    { text: '数据库迁移与发布', link: '/node/部署与运维/数据库迁移与发布' },
                    { text: 'CI-CD 自动化部署', link: '/node/部署与运维/CI-CD 自动化部署' },
                    { text: '生产部署实战', link: '/node/部署与运维/生产部署实战' }
                ]
            },
            {
                text: 'PM2',
                collapsed: true,
                items: [{ text: 'PM2 进程管理', link: '/node/部署与运维/PM2/PM2 进程管理' }]
            },
            {
                text: 'Docker',
                collapsed: true,
                items: [
                    { text: 'Docker 容器化', link: '/node/部署与运维/Docker/Docker 容器化' },
                    { text: 'Docker Compose 编排', link: '/node/部署与运维/Docker/Docker Compose 编排' }
                ]
            },
            {
                text: 'Nginx',
                collapsed: true,
                items: [{ text: 'Nginx 反向代理与网关', link: '/node/部署与运维/Nginx/Nginx 反向代理与网关' }]
            }
        ]
    }
]
