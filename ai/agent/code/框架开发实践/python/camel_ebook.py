"""CAMEL 双智能体角色扮演案例：AI 科普电子书（camel-ai 0.2.75）。"""

from camel.models import ModelFactory
from camel.societies import RolePlaying
from camel.types import ModelPlatformType

from config import get_llm_config

TASK_PROMPT = """
创作一本关于"拖延症心理学"的短篇电子书，目标读者是对心理学感兴趣的普通大众。
要求：
1. 内容科学严谨，基于实证研究
2. 语言通俗易懂，避免过多专业术语
3. 包含实用的改善建议和案例分析
4. 篇幅控制在8000-10000字
5. 结构清晰，包含引言、核心章节和总结
"""


def create_model():
    """创建兼容 OpenAI 接口的模型实例。"""
    cfg = get_llm_config()
    return ModelFactory.create(
        model_platform=ModelPlatformType.OPENAI_COMPATIBLE_MODEL,
        model_type=cfg["model"],
        url=cfg["base_url"],
        api_key=cfg["api_key"],
    )


def run_ebook_writing() -> None:
    model = create_model()

    print(f"📖 协作任务:\n{TASK_PROMPT}")
    print("🤝 开始协作对话...")

    role_play_session = RolePlaying(
        assistant_role_name="心理学家",
        user_role_name="作家",
        task_prompt=TASK_PROMPT,
        model=model,
        with_task_specify=False,
        output_language="中文",
    )

    chat_turn_limit, n = 30, 0
    input_msg = role_play_session.init_chat()

    while n < chat_turn_limit:
        n += 1
        print(f"\n--- 第 {n}/{chat_turn_limit} 轮 ---")

        assistant_response, user_response = role_play_session.step(input_msg)

        print(f"\n作家 (AI User):\n\n{user_response.msg.content}")
        print(f"\n心理学家 (AI Assistant):\n\n{assistant_response.msg.content}")

        if (
            "CAMEL_TASK_DONE" in user_response.msg.content
            or "CAMEL_TASK_DONE" in assistant_response.msg.content
        ):
            print("\n✅ 电子书创作完成！")
            break

        input_msg = assistant_response.msg

    print(f"\n总共进行了 {n} 轮协作对话")


if __name__ == "__main__":
    try:
        run_ebook_writing()
    except Exception as exc:
        print(f"❌ 运行错误：{exc}")
        import traceback

        traceback.print_exc()
