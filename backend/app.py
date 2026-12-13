import os
import time
from io import BytesIO

import requests
from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from PIL import Image, ImageEnhance, ImageOps

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024

allowed_origins = [
    origin.strip()
    for origin in os.environ.get("FRONTEND_ORIGIN", "*").split(",")
    if origin.strip()
]

CORS(app, resources={r"/api/*": {"origins": allowed_origins}})


@app.get("/")
def home():
    return jsonify({
        "app": "PhotoStudio AI",
        "status": "running"
    })


@app.get("/api/health")
def health():
    return jsonify({"status": "ok"})


@app.post("/api/enhance")
def enhance():
    uploaded = request.files.get("image")

    if not uploaded:
        return jsonify({"error": "Image field required"}), 400

    try:
        image = ImageOps.autocontrast(
            Image.open(uploaded.stream).convert("RGB"),
            cutoff=1
        )

        image = ImageEnhance.Contrast(image).enhance(1.08)
        image = ImageEnhance.Sharpness(image).enhance(1.35)

        output = BytesIO()
        image.save(output, "JPEG", quality=94)
        output.seek(0)

        return send_file(
            output,
            mimetype="image/jpeg",
            download_name="enhanced.jpg"
        )

    except Exception:
        app.logger.exception("Enhancement failed")
        return jsonify({"error": "Could not process image"}), 400


@app.post("/api/remove-background")
def remove_background():
    uploaded = request.files.get("image")

    if not uploaded:
        return jsonify({"error": "Image field required"}), 400

    api_key = os.environ.get("REMOVE_BG_API_KEY")

    if not api_key:
        return jsonify({"error": "Background API key is missing"}), 500

    try:
        image_bytes = uploaded.read()

        if not image_bytes:
            return jsonify({"error": "Empty image uploaded"}), 400

        headers = {"x-api-key": api_key}

        files = {
            "image_file": (
                uploaded.filename or "photo.jpg",
                image_bytes,
                uploaded.mimetype or "application/octet-stream"
            )
        }

        response = requests.post(
            "https://removebackground.dev/v1/remove",
            headers=headers,
            files=files,
            timeout=(15, 120)
        )

        if response.status_code == 202:
            job = response.json()
            job_id = job.get("id")
            result_url = job.get("result_url")

            if not result_url and job_id:
                result_url = (
                    f"https://removebackground.dev/v1/jobs/"
                    f"{job_id}/result"
                )

            if not result_url:
                return jsonify({
                    "error": "API did not return job result"
                }), 502

            deadline = time.monotonic() + 300

            while time.monotonic() < deadline:
                time.sleep(2)

                response = requests.get(
                    result_url,
                    headers=headers,
                    timeout=30
                )

                if response.status_code == 409:
                    continue

                break
            else:
                return jsonify({
                    "error": "Background removal timed out"
                }), 504

        content_type = response.headers.get(
            "Content-Type", ""
        ).split(";")[0].lower()

        if response.status_code != 200:
            app.logger.error(
                "Background API error: %s",
                response.text[:500]
            )
            return jsonify({
                "error": "Background removal failed",
                "api_status": response.status_code
            }), 502

        if content_type not in [
            "image/png",
            "image/jpeg",
            "image/webp"
        ]:
            return jsonify({
                "error": "API did not return a valid image"
            }), 502

        output = BytesIO(response.content)
        output.seek(0)

        extension = {
            "image/png": "png",
            "image/jpeg": "jpg",
            "image/webp": "webp"
        }[content_type]

        return send_file(
            output,
            mimetype=content_type,
            download_name=f"background-removed.{extension}"
        )

    except requests.RequestException:
        app.logger.exception("Background API connection failed")
        return jsonify({
            "error": "Could not connect to background API"
        }), 502

    except Exception:
        app.logger.exception("Background removal failed")
        return jsonify({
            "error": "Could not process this image"
        }), 500


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({
        "error": "Image is too large. Maximum size is 15 MB."
    }), 413


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)