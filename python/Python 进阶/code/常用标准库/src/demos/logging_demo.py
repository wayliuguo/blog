"""logging：级别、logger 名、可开关，比 print 多出来的三件事。"""

import logging


def main():
    # format 不含时间戳保证输出稳定；print 加 flush，输出重定向时也不与日志乱序
    logging.basicConfig(level=logging.INFO, format='%(levelname)s %(name)s - %(message)s')
    post = logging.getLogger('app.post')

    print('--- 级别从 INFO 起，低于级别的直接被过滤 ---', flush=True)
    post.info('文章已发布: 类型注解')
    post.warning('评论区有 1 条待审核')
    post.error('图片上传超时')
    post.debug('这条 DEBUG 低于级别，不会出现')

    print('--- setLevel(ERROR) 后，该 logger 的低级别全部静音 ---', flush=True)
    post.setLevel(logging.ERROR)
    post.info('这条会被过滤掉')
    post.error('只有 ERROR 还能出来')
