import os
from io import BytesIO

from flask import Flask, request, jsonify, send_file, send_from_directory
from flask_cors import CORS
from rembg import remove, new_session
from PIL import Image, ImageEnhance, ImageOps

# Project folder path
PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

app = Flask(__name__)

# Maximum upload size: 15 MB
app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024

CORS(app)

# Load AI model only once
ai_session = None


def get_ai_session():
    global ai_session

    if ai_session is None:
        ai_session = new_session("isnet-general-use")

    return ai_session


# Home Route
@app.get("/")
def home():
    return send_from_directory(PROJECT_DIR, "index.html")


# CSS File
@app.get("/style.css")
def style():
    return send_from_directory(PROJECT_DIR, "style.css")


# JavaScript File
@app.get("/script.js")
def javascript():
    return send_from_directory(PROJECT_DIR, "script.js")


# Health Check
@app.get("/api/health")
def health():
    return jsonify({
        "status": "ok"
    })


# Image Enhancement API
@app.post("/api/enhance")
def enhance():

    uploaded = request.files.get("image")

    if not uploaded:
        return jsonify({
            "error": "Image field required"
        }), 400

    try:
        image = Image.open(uploaded.stream)
        image = ImageOps.exif_transpose(image)
        image = image.convert("RGB")

        image = ImageOps.autocontrast(image, cutoff=1)
        image = ImageEnhance.Contrast(image).enhance(1.08)
        image = ImageEnhance.Sharpness(image).enhance(1.35)

        output = BytesIO()

        image.save(
            output,
            format="JPEG",
            quality=94
        )

        output.seek(0)

        return send_file(
            output,
            mimetype="image/jpeg",
            download_name="enhanced.jpg"
        )

    except Exception:
        app.logger.exception("Image enhancement failed")

        return jsonify({
            "error": "Could not enhance image"
        }), 400


# AI Background Removal API
@app.post("/api/remove-background")
def remove_background():

    uploaded = request.files.get("image")

    if not uploaded:
        return jsonify({
            "error": "Image field required"
        }), 400

    try:
        image_bytes = uploaded.read()

        if not image_bytes:
            return jsonify({
                "error": "Empty image uploaded"
            }), 400

        result = remove(
            image_bytes,
            session=get_ai_session()
        )

        output = BytesIO(result)
        output.seek(0)

        return send_file(
            output,
            mimetype="image/png",
            download_name="background-removed.png"
        )

    except Exception:
        app.logger.exception("Background removal failed")

        return jsonify({
            "error": "Background removal failed"
        }), 500


# File Size Error Handler
@app.errorhandler(413)
def file_too_large(error):
    return jsonify({
        "error": "Maximum image size is 15 MB"
    }), 413


# Start Flask Server
if __name__ == "__main__":

    port = int(os.environ.get("PORT", 5000))

    app.run(
        host="0.0.0.0",
        port=port,
        debug=False
    )