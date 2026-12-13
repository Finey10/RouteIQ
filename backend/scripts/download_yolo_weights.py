"""
Optional Helper: Download custom pothole-trained YOLOv8 weights (.pt) from YOLO_MODEL_URL.

Usage (on instances with >= 2 GB RAM and full requirements.txt installed):
    export YOLO_MODEL_URL="https://example.com/pothole_yolov8n.pt"
    python backend/scripts/download_yolo_weights.py
"""

import os
from pathlib import Path
import httpx


def main() -> int:
    url = os.getenv("YOLO_MODEL_URL", "").strip()
    dest = Path(os.getenv("YOLO_MODEL_PATH", "models/pothole_yolov8n.pt"))
    if not url:
        print("YOLO_MODEL_URL is not set. Skipping weight download (simulated OpenCV fallback remains active).")
        return 0

    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading YOLO weights from {url} -> {dest} ...")
    with httpx.stream("GET", url, follow_redirects=True, timeout=120.0) as resp:
        resp.raise_for_status()
        with dest.open("wb") as f:
            for chunk in resp.iter_bytes():
                f.write(chunk)
    print(f"Saved {dest} ({dest.stat().st_size} bytes). Set YOLO_MODEL_PATH={dest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
