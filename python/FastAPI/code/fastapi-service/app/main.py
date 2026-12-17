import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .cache import get_cache
from .config import settings
from .db import Base, engine
from .middleware import add_process_time
from .routers import auth, users

logging.basicConfig(level=logging.INFO, format='%(levelname)s %(name)s %(message)s')
logger = logging.getLogger('app')


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    logger.info('数据库就绪: %s', engine.url.render_as_string(hide_password=True))
    logger.info('缓存后端: %s', settings.cache_backend)
    yield


app = FastAPI(title=settings.app_name, version='0.1.0', lifespan=lifespan)

app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])
app.middleware('http')(add_process_time)

app.include_router(users.router)
app.include_router(auth.router)


@app.exception_handler(Exception)
async def unhandled_exception(request: Request, exc: Exception) -> JSONResponse:
    logger.exception('未捕获异常: %s %s', request.method, request.url.path)
    return JSONResponse(status_code=500, content={'detail': '服务器内部错误'})


@app.get('/health', tags=['ops'])
def health() -> dict:
    return {
        'status': 'ok',
        'app': settings.app_name,
        'database': engine.url.get_backend_name(),
        'cache': get_cache().backend,
    }
