"""三国狼人杀 - 基于 AgentScope 的狼人杀游戏（agentscope 1.0.2）。"""

import asyncio
import random
from collections import Counter
from typing import Dict, List, Optional

from agentscope.agent import AgentBase, ReActAgent
from agentscope.formatter import OpenAIMultiAgentFormatter
from agentscope.message import Msg
from agentscope.model import OpenAIChatModel
from agentscope.pipeline import MsgHub, fanout_pipeline, sequential_pipeline

from agentscope_models import (
    DiscussionModelCN,
    WerewolfKillModelCN,
    WitchActionModelCN,
    get_seer_model_cn,
    get_vote_model_cn,
)
from agentscope_prompts import ChinesePrompts
from config import get_llm_config

MAX_GAME_ROUND = 10
MAX_DISCUSSION_ROUND = 3
CHARACTERS = ["刘备", "关羽", "张飞", "诸葛亮", "赵云", "曹操", "司马懿", "周瑜", "孙权"]

ROLE_ABILITIES = {
    "狼人": "夜晚可以与其他狼人协商击杀一名玩家。",
    "预言家": "每晚可以查验一名玩家的身份。",
    "女巫": "拥有解药和毒药各一瓶，可以救人或杀人。",
    "村民": "无特殊技能，依靠推理和投票。",
}


def format_player_list(players: List[AgentBase]) -> str:
    return "、".join(player.name for player in players) if players else "无玩家"


def majority_vote(votes: Dict[str, Optional[str]]) -> tuple[str, int]:
    counts = Counter(target for target in votes.values() if target)
    if not counts:
        return "无人", 0
    return counts.most_common(1)[0]


def check_winning(alive_players: List[AgentBase], roles: Dict[str, str]) -> Optional[str]:
    alive_roles = [roles.get(player.name, "村民") for player in alive_players]
    werewolf_count = alive_roles.count("狼人")
    villager_count = len(alive_roles) - werewolf_count
    if werewolf_count == 0:
        return "好人阵营胜利！所有狼人已被淘汰！"
    if werewolf_count >= villager_count:
        return "狼人阵营胜利！狼人数量已达到或超过好人！"
    return None


def get_metadata(msg: Optional[Msg]) -> Optional[dict]:
    metadata = getattr(msg, "metadata", None)
    return metadata if isinstance(metadata, dict) else None


async def ask_structured(agent: AgentBase, structured_model: Optional[type] = None) -> Optional[Msg]:
    """调用智能体并捕获异常，返回 None 表示本次行动失败。"""
    try:
        if structured_model is None:
            return await agent()
        return await agent(structured_model=structured_model)
    except Exception as exc:
        print(f"⚠️ {agent.name} 行动失败：{exc}")
        return None


class GameModerator:
    """游戏主持人：发布公告消息。"""

    def __init__(self) -> None:
        self.name = "游戏主持人"

    async def announce(self, content: str) -> Msg:
        msg = Msg(name=self.name, content=f"📢 {content}", role="system")
        print(f"\n[{self.name}] {msg.content}")
        return msg

    async def night_announcement(self, round_num: int) -> Msg:
        return await self.announce(f"🌙 第{round_num}夜降临，天黑请闭眼...")

    async def day_announcement(self, round_num: int) -> Msg:
        return await self.announce(f"☀️ 第{round_num}天天亮了，请大家睁眼...")

    async def death_announcement(self, dead_players: List[str]) -> Msg:
        if not dead_players:
            return await self.announce("昨夜平安无事，无人死亡。")
        return await self.announce(f"昨夜，{'、'.join(dead_players)}不幸遇害。")

    async def vote_result_announcement(self, voted_out: str, vote_count: int) -> Msg:
        return await self.announce(f"投票结果：{voted_out}以{vote_count}票被淘汰出局。")

    async def game_over_announcement(self, winner: str) -> Msg:
        return await self.announce(f"🎉 游戏结束！{winner}")


class ThreeKingdomsWerewolfGame:
    """三国狼人杀游戏主类。"""

    def __init__(self, model: OpenAIChatModel) -> None:
        self.model = model
        self.formatter = OpenAIMultiAgentFormatter()
        self.players: Dict[str, ReActAgent] = {}
        self.roles: Dict[str, str] = {}
        self.alive_players: List[ReActAgent] = []
        self.werewolves: List[ReActAgent] = []
        self.villagers: List[ReActAgent] = []
        self.seer: List[ReActAgent] = []
        self.witch: List[ReActAgent] = []
        self.moderator = GameModerator()
        self.witch_has_antidote = True
        self.witch_has_poison = True

    async def create_player(self, role: str, character: str) -> ReActAgent:
        agent = ReActAgent(
            name=character,
            sys_prompt=ChinesePrompts.get_role_prompt(role, character),
            model=self.model,
            formatter=self.formatter,
        )
        self.roles[character] = role
        await agent.observe(
            await self.moderator.announce(
                f"【{character}】你在这场三国狼人杀中扮演{role}，"
                f"你的角色是{character}。{ROLE_ABILITIES[role]}"
            )
        )
        self.players[character] = agent
        return agent

    async def setup_game(self, player_count: int = 6) -> None:
        print("🎮 开始设置三国狼人杀游戏...")
        roles = ["狼人", "狼人", "预言家", "女巫", "村民", "村民"][:player_count]
        characters = random.sample(CHARACTERS, player_count)

        for role, character in zip(roles, characters):
            agent = await self.create_player(role, character)
            self.alive_players.append(agent)
            if role == "狼人":
                self.werewolves.append(agent)
            elif role == "预言家":
                self.seer.append(agent)
            elif role == "女巫":
                self.witch.append(agent)
            else:
                self.villagers.append(agent)

        await self.moderator.announce(
            f"三国狼人杀游戏开始！参与者：{format_player_list(self.alive_players)}"
        )
        print(f"✅ 游戏设置完成，共{len(self.alive_players)}名玩家")

    async def werewolf_phase(self, round_num: int) -> Optional[str]:
        if not self.werewolves:
            return None

        await self.moderator.announce("🐺 狼人请睁眼，选择今晚要击杀的目标...")
        async with MsgHub(
            self.werewolves,
            enable_auto_broadcast=True,
            announcement=await self.moderator.announce(
                f"狼人们，请讨论今晚的击杀目标。存活玩家：{format_player_list(self.alive_players)}"
            ),
        ) as werewolves_hub:
            for _ in range(MAX_DISCUSSION_ROUND):
                for wolf in self.werewolves:
                    await ask_structured(wolf, DiscussionModelCN)

            werewolves_hub.set_auto_broadcast(False)
            try:
                kill_votes = await fanout_pipeline(
                    self.werewolves,
                    msg=await self.moderator.announce("请选择击杀目标"),
                    structured_model=WerewolfKillModelCN,
                    enable_gather=True,
                )
            except Exception as exc:
                print(f"⚠️ 狼人投票阶段异常：{exc}")
                kill_votes = []

            wolf_names = {wolf.name for wolf in self.werewolves}
            valid_targets = [p.name for p in self.alive_players if p.name not in wolf_names]
            votes: Dict[str, Optional[str]] = {}
            for index, wolf in enumerate(self.werewolves):
                vote_msg = kill_votes[index] if index < len(kill_votes) else None
                metadata = get_metadata(vote_msg)
                target = metadata.get("target") if metadata else None
                if target not in valid_targets:
                    target = random.choice(valid_targets) if valid_targets else None
                    print(f"⚠️ {wolf.name} 的击杀目标无效，随机选择：{target}")
                votes[wolf.name] = target

            killed_player, _ = majority_vote(votes)
            return None if killed_player == "无人" else killed_player

    async def seer_phase(self) -> None:
        if not self.seer:
            return

        seer_agent = self.seer[0]
        await self.moderator.announce("🔮 预言家请睁眼，选择要查验的玩家...")
        check_result = await ask_structured(seer_agent, get_seer_model_cn(self.alive_players))
        metadata = get_metadata(check_result)
        target_name = metadata.get("target") if metadata else None
        if not target_name:
            print("⚠️ 预言家查验失败或未选择目标，跳过此阶段")
            return

        target_role = self.roles.get(target_name, "村民")
        await seer_agent.observe(
            await self.moderator.announce(
                f"查验结果：{target_name}是{'狼人' if target_role == '狼人' else '好人'}"
            )
        )

    async def witch_phase(self, killed_player: Optional[str]) -> tuple[Optional[str], Optional[str]]:
        if not self.witch:
            return killed_player, None

        witch_agent = self.witch[0]
        await self.moderator.announce("🧙‍♀️ 女巫请睁眼...")
        death_info = f"今晚{killed_player}被狼人击杀" if killed_player else "今晚平安无事"
        await witch_agent.observe(await self.moderator.announce(death_info))

        witch_action = await ask_structured(witch_agent, WitchActionModelCN)
        metadata = get_metadata(witch_action)
        saved_player = None
        poisoned_player = None

        if metadata is None:
            print("⚠️ 女巫行动失败，视为不使用技能")
        else:
            if metadata.get("use_antidote") and self.witch_has_antidote and killed_player:
                saved_player = killed_player
                self.witch_has_antidote = False
                await witch_agent.observe(
                    await self.moderator.announce(f"你使用解药救了{killed_player}")
                )
            if metadata.get("use_poison") and self.witch_has_poison:
                target = metadata.get("target_name")
                alive_names = {player.name for player in self.alive_players}
                if target in alive_names and target != saved_player:
                    poisoned_player = target
                    self.witch_has_poison = False
                    await witch_agent.observe(
                        await self.moderator.announce(f"你使用毒药毒杀了{target}")
                    )
                else:
                    print(f"⚠️ 女巫毒杀目标无效（{target}），视为未使用毒药")

        final_killed = killed_player if not saved_player else None
        return final_killed, poisoned_player

    def update_alive_players(self, dead_players: List[str]) -> None:
        for dead_name in dead_players:
            if not dead_name:
                continue
            self.alive_players = [p for p in self.alive_players if p.name != dead_name]
            self.werewolves = [p for p in self.werewolves if p.name != dead_name]
            self.villagers = [p for p in self.villagers if p.name != dead_name]
            self.seer = [p for p in self.seer if p.name != dead_name]
            self.witch = [p for p in self.witch if p.name != dead_name]

    async def day_phase(self, round_num: int) -> Optional[str]:
        await self.moderator.day_announcement(round_num)
        async with MsgHub(
            self.alive_players,
            enable_auto_broadcast=True,
            announcement=await self.moderator.announce(
                f"现在开始自由讨论。存活玩家：{format_player_list(self.alive_players)}"
            ),
        ) as all_hub:
            try:
                await sequential_pipeline(self.alive_players)
            except Exception as exc:
                print(f"⚠️ 白天讨论阶段异常：{exc}")

            all_hub.set_auto_broadcast(False)
            try:
                vote_msgs = await fanout_pipeline(
                    self.alive_players,
                    msg=await self.moderator.announce("请投票选择要淘汰的玩家"),
                    structured_model=get_vote_model_cn(self.alive_players),
                    enable_gather=True,
                )
            except Exception as exc:
                print(f"⚠️ 投票阶段异常：{exc}")
                vote_msgs = []

            alive_names = {player.name for player in self.alive_players}
            votes: Dict[str, Optional[str]] = {}
            for index, player in enumerate(self.alive_players):
                vote_msg = vote_msgs[index] if index < len(vote_msgs) else None
                metadata = get_metadata(vote_msg)
                vote = metadata.get("vote") if metadata else None
                if vote not in alive_names:
                    print(f"⚠️ {player.name} 的投票无效，视为弃票")
                    vote = None
                votes[player.name] = vote

            voted_out, vote_count = majority_vote(votes)
            await self.moderator.vote_result_announcement(voted_out, vote_count)
            return None if voted_out == "无人" else voted_out

    async def run_game(self) -> None:
        await self.setup_game()

        for round_num in range(1, MAX_GAME_ROUND + 1):
            print(f"\n🌙 === 第{round_num}轮游戏开始 ===")
            await self.moderator.night_announcement(round_num)

            killed_player = await self.werewolf_phase(round_num)
            await self.seer_phase()
            final_killed, poisoned_player = await self.witch_phase(killed_player)

            night_deaths = [p for p in [final_killed, poisoned_player] if p]
            self.update_alive_players(night_deaths)
            await self.moderator.death_announcement(night_deaths)

            winner = check_winning(self.alive_players, self.roles)
            if winner:
                await self.moderator.game_over_announcement(winner)
                return

            voted_out = await self.day_phase(round_num)
            day_deaths = [p for p in [voted_out] if p]
            self.update_alive_players(day_deaths)

            winner = check_winning(self.alive_players, self.roles)
            if winner:
                await self.moderator.game_over_announcement(winner)
                return

            print(f"第{round_num}轮结束，存活玩家：{format_player_list(self.alive_players)}")


async def main() -> None:
    try:
        cfg = get_llm_config()
    except RuntimeError as exc:
        print(f"❌ {exc}")
        return

    print("🎮 欢迎来到三国狼人杀！")
    model = OpenAIChatModel(
        model_name=cfg["model"],
        api_key=cfg["api_key"],
        client_args={"base_url": cfg["base_url"]},
        stream=False,
    )
    game = ThreeKingdomsWerewolfGame(model)
    await game.run_game()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except Exception as exc:
        print(f"❌ 游戏运行出错：{exc}")
        import traceback

        traceback.print_exc()
