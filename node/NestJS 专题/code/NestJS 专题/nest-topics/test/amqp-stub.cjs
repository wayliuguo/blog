// jest 环境的 amqp-connection-manager 替身：e2e 用例不触达 RMQ 连接
module.exports = {
  AmqpConnectionManager: class {},
  ChannelWrapper: class {},
  createContainer: () => ({ create: () => ({}) }),
  connect: () => ({}),
};
