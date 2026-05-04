#!/usr/bin/env python3
"""
贪吃蛇小游戏 (Snake Game)
使用方向键控制蛇的移动，吃到食物得分，碰到墙壁或自身则游戏结束。

Controls:
  Arrow keys / WASD - Move snake
  P                 - Pause/Resume
  Q / ESC           - Quit
"""

import curses
import random
import time

# ──────────────────────────────────────────────
# Constants
# ──────────────────────────────────────────────
DIRECTIONS = {
    curses.KEY_UP:    (-1,  0),
    curses.KEY_DOWN:  ( 1,  0),
    curses.KEY_LEFT:  ( 0, -1),
    curses.KEY_RIGHT: ( 0,  1),
    ord('w'):         (-1,  0),
    ord('s'):         ( 1,  0),
    ord('a'):         ( 0, -1),
    ord('d'):         ( 0,  1),
    ord('W'):         (-1,  0),
    ord('S'):         ( 1,  0),
    ord('A'):         ( 0, -1),
    ord('D'):         ( 0,  1),
}

OPPOSITES = {
    (-1,  0): ( 1,  0),
    ( 1,  0): (-1,  0),
    ( 0, -1): ( 0,  1),
    ( 0,  1): ( 0, -1),
}

INITIAL_SPEED   = 0.15   # seconds per frame
MIN_SPEED       = 0.04
SPEED_INCREMENT = 0.005  # speed-up per food eaten

# Colour pair IDs
CP_BORDER = 1
CP_SNAKE  = 2
CP_HEAD   = 3
CP_FOOD   = 4
CP_SCORE  = 5
CP_MSG    = 6


# ──────────────────────────────────────────────
# Helper: draw bordered game area
# ──────────────────────────────────────────────
def draw_border(win, rows, cols):
    win.attron(curses.color_pair(CP_BORDER))
    win.border()
    win.attroff(curses.color_pair(CP_BORDER))


# ──────────────────────────────────────────────
# Place food at a random empty cell
# ──────────────────────────────────────────────
def place_food(snake_set, rows, cols):
    while True:
        pos = (random.randint(1, rows - 2), random.randint(1, cols - 2))
        if pos not in snake_set:
            return pos


# ──────────────────────────────────────────────
# Render one frame
# ──────────────────────────────────────────────
def render(win, snake, food, score, level, paused, rows, cols):
    win.erase()
    draw_border(win, rows, cols)

    # Food
    win.attron(curses.color_pair(CP_FOOD) | curses.A_BOLD)
    win.addch(food[0], food[1], '@')
    win.attroff(curses.color_pair(CP_FOOD) | curses.A_BOLD)

    # Snake body
    win.attron(curses.color_pair(CP_SNAKE))
    for seg in list(snake)[1:]:
        win.addch(seg[0], seg[1], 'o')
    win.attroff(curses.color_pair(CP_SNAKE))

    # Snake head
    win.attron(curses.color_pair(CP_HEAD) | curses.A_BOLD)
    win.addch(snake[0][0], snake[0][1], 'O')
    win.attroff(curses.color_pair(CP_HEAD) | curses.A_BOLD)

    # Score & level bar
    bar = f' 得分: {score}  等级: {level}  长度: {len(snake)} '
    win.attron(curses.color_pair(CP_SCORE) | curses.A_BOLD)
    win.addstr(0, max(1, (cols - len(bar)) // 2), bar)
    win.attroff(curses.color_pair(CP_SCORE) | curses.A_BOLD)

    if paused:
        msg = '[ 已暂停 — 按 P 继续 ]'
        win.attron(curses.color_pair(CP_MSG) | curses.A_BOLD)
        win.addstr(rows // 2, max(1, (cols - len(msg)) // 2), msg)
        win.attroff(curses.color_pair(CP_MSG) | curses.A_BOLD)

    win.refresh()


# ──────────────────────────────────────────────
# Show start / game-over overlay
# ──────────────────────────────────────────────
def show_overlay(win, lines, rows, cols):
    win.erase()
    draw_border(win, rows, cols)
    start_row = (rows - len(lines)) // 2
    for i, line in enumerate(lines):
        r = start_row + i
        c = max(1, (cols - len(line)) // 2)
        win.attron(curses.color_pair(CP_MSG) | curses.A_BOLD)
        win.addstr(r, c, line)
        win.attroff(curses.color_pair(CP_MSG) | curses.A_BOLD)
    win.refresh()


# ──────────────────────────────────────────────
# Main game loop
# ──────────────────────────────────────────────
def game_loop(win):
    curses.curs_set(0)
    win.nodelay(True)
    win.keypad(True)

    # Colour setup
    curses.start_color()
    curses.use_default_colors()
    curses.init_pair(CP_BORDER, curses.COLOR_CYAN,    -1)
    curses.init_pair(CP_SNAKE,  curses.COLOR_GREEN,   -1)
    curses.init_pair(CP_HEAD,   curses.COLOR_WHITE,   -1)
    curses.init_pair(CP_FOOD,   curses.COLOR_RED,     -1)
    curses.init_pair(CP_SCORE,  curses.COLOR_YELLOW,  -1)
    curses.init_pair(CP_MSG,    curses.COLOR_MAGENTA, -1)

    rows, cols = win.getmaxyx()

    # ── Welcome screen ──
    show_overlay(win, [
        '  贪 吃 蛇  Snake Game  ',
        '',
        ' 方向键 / WASD  移动蛇 ',
        '   P  暂停 / 继续      ',
        ' Q / ESC  退出游戏     ',
        '',
        '  按任意键开始游戏...  ',
    ], rows, cols)

    while True:
        key = win.getch()
        if key in (ord('q'), ord('Q'), 27):
            return
        if key != -1:
            break

    # ── Initialise snake ──
    mid_r, mid_c = rows // 2, cols // 2
    snake     = [(mid_r, mid_c), (mid_r, mid_c + 1), (mid_r, mid_c + 2)]
    snake_set = set(snake)
    direction = (0, -1)   # moving left initially
    food      = place_food(snake_set, rows, cols)
    score     = 0
    level     = 1
    speed     = INITIAL_SPEED
    paused    = False
    last_tick = time.monotonic()

    while True:
        now = time.monotonic()
        key = win.getch()

        # Quit
        if key in (ord('q'), ord('Q'), 27):
            break

        # Pause
        if key in (ord('p'), ord('P')):
            paused = not paused
            if not paused:
                last_tick = time.monotonic()

        if paused:
            render(win, snake, food, score, level, paused, rows, cols)
            time.sleep(0.05)
            continue

        # Direction change (forbid 180° reversal)
        if key in DIRECTIONS:
            new_dir = DIRECTIONS[key]
            if new_dir != OPPOSITES.get(direction):
                direction = new_dir

        # Advance at fixed interval
        if now - last_tick < speed:
            render(win, snake, food, score, level, paused, rows, cols)
            time.sleep(0.01)
            continue

        last_tick = now

        # Compute new head
        head      = snake[0]
        new_head  = (head[0] + direction[0], head[1] + direction[1])

        # Wall collision
        if not (1 <= new_head[0] < rows - 1 and 1 <= new_head[1] < cols - 1):
            break

        # Self collision
        if new_head in snake_set:
            break

        # Move snake
        snake.insert(0, new_head)
        snake_set.add(new_head)

        if new_head == food:
            score += 10
            level  = score // 50 + 1
            speed  = max(MIN_SPEED, INITIAL_SPEED - SPEED_INCREMENT * (score // 10))
            food   = place_food(snake_set, rows, cols)
        else:
            tail = snake.pop()
            snake_set.discard(tail)

        render(win, snake, food, score, level, paused, rows, cols)

    # ── Game over screen ──
    show_overlay(win, [
        '  游 戏 结 束  GAME OVER  ',
        '',
        f'  最终得分: {score}  等级: {level}  ',
        f'  蛇的长度: {len(snake)}           ',
        '',
        '  按任意键退出...         ',
    ], rows, cols)

    win.nodelay(False)
    win.getch()


# ──────────────────────────────────────────────
# Entry point
# ──────────────────────────────────────────────
def main():
    try:
        curses.wrapper(game_loop)
    except KeyboardInterrupt:
        pass
    print("感谢游玩贪吃蛇！(Thanks for playing Snake!)")


if __name__ == '__main__':
    main()
