import logging
import time

from fastapi import Request

logger = logging.getLogger('app.timing')


async def add_process_time(request: Request, call_next):
    started = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started) * 1000
    response.headers['X-Process-Time-Ms'] = f'{elapsed_ms:.2f}'
    logger.info('%s %s -> %s', request.method, request.url.path, response.status_code)
    return response
