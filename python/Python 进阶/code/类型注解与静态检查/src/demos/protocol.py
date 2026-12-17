"""Protocol：不靠继承，把「有 .render() 就行」写进函数签名。"""

from typing import Protocol


class Renderable(Protocol):
    def render(self) -> str:
        ...


class Page:
    def __init__(self, title: str) -> None:
        self.title = title

    def render(self) -> str:
        return f'<h1>{self.title}</h1>'


class Button:
    def __init__(self, label: str) -> None:
        self.label = label

    def render(self) -> str:
        return f'<button>{self.label}</button>'


class Badge:
    """名字对不上 Protocol：只有 draw()，没有 render()。"""

    def __init__(self, text: str) -> None:
        self.text = text

    def draw(self) -> str:
        return f'[{self.text}]'


def render(app: list[Renderable]) -> str:
    return '\n'.join(item.render() for item in app)


def main():
    print('=== 1) 没有继承关系，只要有 .render() 就能传进来 ===')
    print(render([Page('首页'), Button('提交')]))

    print('\n=== 2) 名字对不上，要到调用时才炸，静态检查则提前拦住 ===')
    try:
        render([Badge('新')])
    except AttributeError as exc:
        print('Badge 只有 draw()，render() 调用时才报错:', exc)
