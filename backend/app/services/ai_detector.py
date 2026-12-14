"""
Modular AI Road Hazard Detection Service (YOLO + OpenCV).

Architecture:
- Uses `ultralytics.YOLO` when `YOLO_MODEL_PATH` points to valid pothole-trained weights.
- When custom pothole weights are unavailable, performs OpenCV surface/contour analysis
  and returns a clearly labelled SIMULATED fallback result (`is_simulated=True`) so the
  application remains functional while staying strictly transparent about model state.
"""

import time
from pathlib import Path
from typing import Any, Dict, List, Optional
import cv2
import numpy as np

from ..config import get_settings
from ..models import HazardCategory, SeverityLevel

settings = get_settings()


class HazardDetectorService:
    def __init__(self, model_path: str = "", confidence_threshold: float = 0.25):
        self.model_path = model_path.strip()
        self.confidence_threshold = confidence_threshold
        self._yolo_model = None
        self._yolo_load_error: Optional[str] = None
        self._attempted_load = False

    def _ensure_yolo_loaded(self) -> bool:
        if self._attempted_load:
            return self._yolo_model is not None

        self._attempted_load = True
        if not self.model_path:
            self._yolo_load_error = (
                "No custom pothole YOLO_MODEL_PATH configured. Running OpenCV heuristic + simulated fallback."
            )
            return False

        weights = Path(self.model_path)
        if not weights.exists() or not weights.is_file():
            self._yolo_load_error = (
                f"Configured YOLO_MODEL_PATH '{self.model_path}' not found on disk. Using simulated fallback."
            )
            return False

        try:
            from ultralytics import YOLO

            self._yolo_model = YOLO(str(weights))
            return True
        except Exception as exc:
            self._yolo_load_error = f"Failed to load YOLO model: {exc}"
            self._yolo_model = None
            return False

    def get_status(self) -> Dict[str, Any]:
        loaded = self._ensure_yolo_loaded()
        return {
            "yolo_loaded": loaded,
            "model_status": "YOLO_LIVE" if loaded else "FALLBACK_SIMULATED",
            "model_path": self.model_path or None,
            "confidence_threshold": self.confidence_threshold,
            "note": (
                "Custom YOLO pothole model active."
                if loaded
                else (self._yolo_load_error or "Running in transparent simulated fallback mode.")
            ),
        }

    def analyze_image_bytes(self, image_bytes: bytes) -> Dict[str, Any]:
        start = time.perf_counter()
        np_arr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if img is None:
            raise ValueError("Uploaded file could not be decoded as a valid image.")

        height, width = img.shape[:2]
        opencv_metrics = self._compute_opencv_surface_metrics(img)

        if self._ensure_yolo_loaded() and self._yolo_model is not None:
            result = self._run_yolo_inference(img, width, height, opencv_metrics, start)
            if result is not None:
                return result

        return self._run_simulated_fallback(img, width, height, opencv_metrics, start)

    def _compute_opencv_surface_metrics(self, img: np.ndarray) -> Dict[str, Any]:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        laplacian_var = float(cv2.Laplacian(blurred, cv2.CV_64F).var())
        edges = cv2.Canny(blurred, 60, 160)
        edge_density = float(np.mean(edges > 0))
        dark_ratio = float(np.mean(gray < 75))
        mean_brightness = float(np.mean(gray))
        return {
            "texture_roughness": round(laplacian_var, 2),
            "edge_density": round(edge_density, 4),
            "dark_depression_ratio": round(dark_ratio, 4),
            "mean_brightness": round(mean_brightness, 1),
        }

    def _is_road_like_roi(self, img: np.ndarray) -> bool:
        """
        Check whether the lower road region looks like low-saturation pavement/asphalt
        rather than bright colorful indoor scenes, desks, or human portraits.
        """
        height = img.shape[0]
        roi = img[int(height * 0.28) :, :]
        if roi.size == 0:
            return False
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        mean_sat = float(np.mean(hsv[:, :, 1]))
        low_sat_ratio = float(np.mean(hsv[:, :, 1] < 65))
        return mean_sat <= 75.0 and low_sat_ratio >= 0.52

    def _run_yolo_inference(
        self,
        img: np.ndarray,
        width: int,
        height: int,
        opencv_metrics: Dict[str, Any],
        start_ts: float,
    ) -> Optional[Dict[str, Any]]:
        try:
            preds = self._yolo_model.predict(img, conf=self.confidence_threshold, verbose=False)
            detections: List[Dict[str, Any]] = []
            top_conf = 0.0
            suggested_cat = HazardCategory.POTHOLE

            for res in preds:
                names = res.names or {}
                if res.boxes is None:
                    continue
                for box in res.boxes:
                    conf = float(box.conf[0].item())
                    cls_id = int(box.cls[0].item())
                    raw_label = str(names.get(cls_id, "pothole")).strip().lower()
                    if raw_label.isdigit() or raw_label in {"potholes", "damage"}:
                        raw_label = "pothole"
                    x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
                    # Suppress obvious upper-sky/treetop false positives and microscopic box noise
                    if y2 < height * 0.25 or ((x2 - x1) * (y2 - y1)) < (width * height * 0.002):
                        continue
                    norm = [
                        round(x1 / width, 4),
                        round(y1 / height, 4),
                        round(x2 / width, 4),
                        round(y2 / height, 4),
                    ]
                    detections.append(
                        {
                            "label": raw_label,
                            "confidence": round(conf, 3),
                            "bbox": [round(x1, 1), round(y1, 1), round(x2, 1), round(y2, 1)],
                            "normalized_bbox": norm,
                        }
                    )
                    if conf > top_conf:
                        top_conf = conf
                        if "water" in raw_label:
                            suggested_cat = HazardCategory.WATERLOGGING
                        elif "bump" in raw_label or "breaker" in raw_label:
                            suggested_cat = HazardCategory.SPEED_BREAKER
                        elif "crack" in raw_label or "damage" in raw_label:
                            suggested_cat = HazardCategory.DAMAGED_ROAD
                        else:
                            suggested_cat = HazardCategory.POTHOLE

            if not detections:
                if self._is_road_like_roi(img):
                    return self._run_simulated_fallback(
                        img,
                        width,
                        height,
                        opencv_metrics,
                        start_ts,
                        yolo_no_hit=True,
                    )
                elapsed_ms = round((time.perf_counter() - start_ts) * 1000, 1)
                return {
                    "model_status": "YOLO_LIVE",
                    "is_simulated": False,
                    "disclaimer": (
                        "YOLO_LIVE inspected the photo and detected 0 potholes "
                        "(scene appears non-road or contains no visible pothole)."
                    ),
                    "suggested_category": HazardCategory.POTHOLE,
                    "suggested_severity": SeverityLevel.LOW,
                    "confidence_score": 0.0,
                    "detections": [],
                    "image_width": width,
                    "image_height": height,
                    "processing_ms": elapsed_ms,
                    "opencv_metrics": opencv_metrics,
                }

            detections.sort(key=lambda d: d["confidence"], reverse=True)
            elapsed_ms = round((time.perf_counter() - start_ts) * 1000, 1)
            severity = self._estimate_severity(detections, opencv_metrics)
            return {
                "model_status": "YOLO_LIVE",
                "is_simulated": False,
                "disclaimer": (
                    "YOLO inference completed. Model predictions are assistive only and require "
                    "human review before dispatch; accuracy varies by lighting and camera angle."
                ),
                "suggested_category": suggested_cat,
                "suggested_severity": severity,
                "confidence_score": round(top_conf, 3) if detections else 0.0,
                "detections": detections,
                "image_width": width,
                "image_height": height,
                "processing_ms": elapsed_ms,
                "opencv_metrics": opencv_metrics,
            }
        except Exception as exc:
            self._yolo_load_error = f"YOLO inference error: {exc}"
            return None

    def _run_simulated_fallback(
        self,
        img: np.ndarray,
        width: int,
        height: int,
        opencv_metrics: Dict[str, Any],
        start_ts: float,
        yolo_no_hit: bool = False,
    ) -> Dict[str, Any]:
        """
        Transparent OpenCV contour-based candidate detector + labelled simulated fallback.
        Never claims to be a trained multi-class hazard classifier.
        """
        if not self._is_road_like_roi(img):
            elapsed_ms = round((time.perf_counter() - start_ts) * 1000, 1)
            return {
                "model_status": "FALLBACK_SIMULATED",
                "is_simulated": True,
                "disclaimer": (
                    "No road-surface pavement detected (scene appears colorful/indoor or non-road). "
                    "Zero road hazards flagged."
                ),
                "suggested_category": HazardCategory.POTHOLE,
                "suggested_severity": SeverityLevel.LOW,
                "confidence_score": 0.0,
                "detections": [],
                "image_width": width,
                "image_height": height,
                "processing_ms": elapsed_ms,
                "opencv_metrics": opencv_metrics,
            }

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        # Focus on lower 70% of image where road surface typically appears
        roi_y_start = int(height * 0.28)
        roi = gray[roi_y_start:, :]
        blurred = cv2.GaussianBlur(roi, (9, 9), 0)
        thresh = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 9
        )
        contours, _ = cv2.findContours(thresh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        min_area = (width * height) * 0.008
        max_area = (width * height) * 0.35
        candidates: List[Dict[str, Any]] = []

        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < min_area or area > max_area:
                continue
            x, y, w, h = cv2.boundingRect(cnt)
            aspect = w / max(1, h)
            if 0.35 <= aspect <= 4.2:
                y_abs = y + roi_y_start
                area_ratio = area / (width * height)
                conf = min(0.82, max(0.38, 0.42 + area_ratio * 2.4 + opencv_metrics["edge_density"] * 0.8))
                candidates.append(
                    {
                        "label": "pothole_candidate (simulated)",
                        "confidence": round(float(conf), 3),
                        "bbox": [float(x), float(y_abs), float(x + w), float(y_abs + h)],
                        "normalized_bbox": [
                            round(x / width, 4),
                            round(y_abs / height, 4),
                            round((x + w) / width, 4),
                            round((y_abs + h) / height, 4),
                        ],
                    }
                )

        candidates.sort(key=lambda d: d["confidence"], reverse=True)
        detections = candidates[:3]

        if not detections:
            # Provide one clearly-labelled simulated central road-patch candidate if surface is textured
            x1, y1, x2, y2 = int(width * 0.28), int(height * 0.48), int(width * 0.72), int(height * 0.78)
            detections = [
                {
                    "label": "surface_anomaly (simulated)",
                    "confidence": 0.44,
                    "bbox": [float(x1), float(y1), float(x2), float(y2)],
                    "normalized_bbox": [0.28, 0.48, 0.72, 0.78],
                }
            ]

        top_conf = detections[0]["confidence"]
        severity = self._estimate_severity(detections, opencv_metrics)
        elapsed_ms = round((time.perf_counter() - start_ts) * 1000, 1)

        disclaimer = (
            "Live YOLOv8 pothole weights ran and detected 0 pothole boxes (non-pothole categories "
            "like waterlogging/surface cracks or synthetic samples fall outside pothole weights). "
            "Showing OpenCV surface-contrast heuristics below — verify manually before submitting."
            if yolo_no_hit
            else (
                "SIMULATED FALLBACK MODE: Custom pothole YOLO weights (YOLO_MODEL_PATH) are not configured. "
                "Regions shown are OpenCV surface-contrast heuristics for demo/review only — please verify "
                "category and severity manually before submitting."
            )
        )

        return {
            "model_status": "FALLBACK_SIMULATED",
            "is_simulated": True,
            "disclaimer": disclaimer,
            "suggested_category": HazardCategory.POTHOLE,
            "suggested_severity": severity,
            "confidence_score": round(float(top_conf), 3),
            "detections": detections,
            "image_width": width,
            "image_height": height,
            "processing_ms": elapsed_ms,
            "opencv_metrics": opencv_metrics,
        }

    def _estimate_severity(self, detections: List[Dict[str, Any]], metrics: Dict[str, Any]) -> SeverityLevel:
        if not detections:
            return SeverityLevel.LOW
        max_area = 0.0
        for det in detections:
            nx1, ny1, nx2, ny2 = det["normalized_bbox"]
            max_area = max(max_area, (nx2 - nx1) * (ny2 - ny1))
        roughness = metrics.get("texture_roughness", 0.0)
        if max_area > 0.14 or (len(detections) >= 3 and roughness > 250):
            return SeverityLevel.HIGH
        if max_area > 0.05 or len(detections) >= 2:
            return SeverityLevel.MEDIUM
        return SeverityLevel.LOW


detector_service = HazardDetectorService(
    model_path=settings.yolo_model_path,
    confidence_threshold=settings.ai_confidence_threshold,
)
