from pathlib import Path

data = Path("site/shots/clips/eco-rewards.gif").read_bytes()
delays = []
start = 0
while True:
    i = data.find(b"\x21\xf9", start)
    if i < 0 or i + 6 >= len(data):
        break
    delays.append(int.from_bytes(data[i + 4 : i + 6], "little"))
    start = i + 6
big = [(n, d) for n, d in enumerate(delays) if d > 50]
print("frames", len(delays), "big", big[:20], "count", len(big))
print("first20", delays[:20])
