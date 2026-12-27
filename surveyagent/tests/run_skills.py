"""Orders for the pages that the writers of the skills made while they worked: weeks and timetables, shared costs, families and schools, offices, other languages.
python tests/run_skills.py [part of a page or order ...] [-v]"""
import asyncio, os
from pathlib import Path
HERE = Path(__file__).parent
os.environ.setdefault("PAGES", str(HERE / "skills")); os.environ.setdefault("ORDERS", str(HERE / "skills/orders.txt"))
import run_daily

if __name__ == "__main__":
    os._exit(0 if asyncio.run(run_daily.main()) else 1)
