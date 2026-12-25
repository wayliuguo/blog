"""三国狼人杀的结构化输出模型（Pydantic）。"""

from typing import Literal, Optional

from agentscope.agent import AgentBase
from pydantic import BaseModel, Field


class DiscussionModelCN(BaseModel):
    """讨论阶段输出格式。"""

    reach_agreement: bool = Field(description="是否已达成一致意见")
    confidence_level: int = Field(description="对当前推理的信心程度(1-10)", ge=1, le=10)
    key_evidence: Optional[str] = Field(description="支持你观点的关键证据", default=None)


def get_vote_model_cn(agents: list[AgentBase]) -> type[BaseModel]:
    """获取白天投票模型：可选值限定为当前存活玩家。"""
    names = tuple(agent.name for agent in agents)

    class VoteModelCN(BaseModel):
        """白天投票输出格式。"""

        vote: Literal[names] = Field(description="你要投票淘汰的玩家姓名")
        reason: str = Field(description="投票理由，简要说明为什么选择此人")
        suspicion_level: int = Field(description="对被投票者的怀疑程度(1-10)", ge=1, le=10)

    return VoteModelCN


class WitchActionModelCN(BaseModel):
    """女巫行动输出格式。"""

    use_antidote: bool = Field(description="是否使用解药救人", default=False)
    use_poison: bool = Field(description="是否使用毒药杀人", default=False)
    target_name: Optional[str] = Field(description="目标玩家姓名（救人或毒杀的对象）", default=None)
    action_reason: Optional[str] = Field(description="行动理由", default=None)


def get_seer_model_cn(agents: list[AgentBase]) -> type[BaseModel]:
    """获取预言家查验模型。"""
    names = tuple(agent.name for agent in agents)

    class SeerModelCN(BaseModel):
        """预言家查验输出格式。"""

        target: Literal[names] = Field(description="要查验的玩家姓名")
        check_reason: str = Field(description="查验此人的原因")
        priority_level: int = Field(description="查验优先级(1-10)", ge=1, le=10)

    return SeerModelCN


class WerewolfKillModelCN(BaseModel):
    """狼人击杀输出格式。"""

    target: str = Field(description="要击杀的玩家姓名")
    kill_strategy: str = Field(description="击杀策略说明")
    team_coordination: Optional[str] = Field(description="与狼队友的配合计划", default=None)
