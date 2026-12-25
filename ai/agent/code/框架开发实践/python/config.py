"""共享配置：从项目根目录的 .env 加载模型配置。"""

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def get_llm_config() -> dict[str, str]:
    """读取 OpenAI 兼容接口的密钥、地址与模型 ID。"""
    api_key = os.getenv("OPENAI_API_KEY")
    base_url = os.getenv("OPENAI_BASE_URL", "https://aihubmix.com/v1")
    model = os.getenv("MODEL_ID", "coding-glm-4.7-free")
    if not api_key:
        raise RuntimeError("请在 .env 文件中配置 OPENAI_API_KEY")
    return {"api_key": api_key, "base_url": base_url, "model": model}
