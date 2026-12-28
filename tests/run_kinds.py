"""Orders for ten kinds of websites that the agent had not seen when they were built: a bank, a board, a calendar, a cinema, a clinic, food (in Spanish and in English), a forum, a house, a player.
python tests/run_kinds.py [part of a page or order ...] [-v]"""
import asyncio, os
from pathlib import Path
HERE = Path(__file__).parent
os.environ.setdefault("PAGES", str(HERE / "kinds")); os.environ.setdefault("ORDERS", str(HERE / "kinds/orders.txt"))
import run_daily

if __name__ == "__main__":
    os._exit(0 if asyncio.run(run_daily.main()) else 1)
