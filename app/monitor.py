"""Read-only uptime probe suitable for a scheduler; no secret values in output."""

import argparse
import json
import sys
import time
from urllib.error import URLError
from urllib.request import urlopen


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="http://127.0.0.1:8000/api/v1/health/db")
    args = parser.parse_args()
    started = time.monotonic()
    try:
        with urlopen(args.url, timeout=10) as response:
            payload = json.load(response)
            ok = response.status == 200 and payload.get("status") == "ok"
    except (URLError, ValueError, TimeoutError):
        ok = False
    print(
        json.dumps(
            {"healthy": ok, "latency_ms": round((time.monotonic() - started) * 1000)}
        )
    )
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
