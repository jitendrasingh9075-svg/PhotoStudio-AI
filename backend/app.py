import os
import gc
import threading
from io import BytesIO

from flask import (
    Flask,
    request,
    jsonify,
    send_file,
    send_from_directory
)

from flask_cors import CORS
from rembg import remove, new_session
from PIL import Image, ImageEnhance, ImageOps


# =====================================
# PROJECT CONFIGURATION
# =====================================

PROJECT_DIR = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

app = Flask(__name__)

# Maximum upload size: 15 MB
app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024

CORS(app)


# =====================================
# AI MODEL CONFIGURATION
# =====================================

ai_session = None

# Prevent simultaneous AI processing
ai_lock = threading.Lock()

# Separate lock for loading AI model
ai_session_lock = threading.Lock()


def get_ai_session():
    global ai_session

    with ai_session_lock:

        if ai_session is None:

            app.logger.info("Loading u2netp AI model...")

            ai_session = new_session("u2netp")

            app.logger.info("AI model loaded successfully.")

    return ai_session


# =====================================
# HOME ROUTE
# =====================================

@app.get("/")
def home():

    return send_from_directory(
        PROJECT_DIR,
        "index.html"
    )


# =====================================
# CSS ROUTE
# =====================================

@app.get("/style.css")
def style():

    return send_from_directory(
        PROJECT_DIR,
        "style.css"
    )


# =====================================
# JAVASCRIPT ROUTE
# =====================================

@app.get("/script.js")
def javascript():

    return send_from_directory(
        PROJECT_DIR,
        "script.js"
    )


# =====================================
# HEALTH CHECK
# =====================================

@app.get("/api/health")
def health():

    return jsonify({
        "status": "ok",
        "app": "PhotoStudio AI"
    })


# =====================================
# IMAGE ENHANCEMENT API
# =====================================

@app.post("/api/enhance")
def enhance():

    uploaded = request.files.get("image")

    if not uploaded:

        return jsonify({
            "error": "Image field required"
        }), 400

    image = None
    output = BytesIO()

    try:

        image = Image.open(uploaded.stream)

        image = ImageOps.exif_transpose(image)
        image = image.convert("RGB")

        # Resize large images
        image.thumbnail(
            (2048, 2048),
            Image.Resampling.LANCZOS
        )

        image = ImageOps.autocontrast(
            image,
            cutoff=1
        )

        image = ImageEnhance.Contrast(
            image
        ).enhance(1.08)

        image = ImageEnhance.Sharpness(
            image
        ).enhance(1.35)

        image.save(
            output,
            format="JPEG",
            quality=90,
            optimize=True
        )

        output.seek(0)

        return send_file(
            output,
            mimetype="image/jpeg",
            download_name="enhanced.jpg"
        )

    except Exception:

        output.close()

        app.logger.exception(
            "Image enhancement failed"
        )

        return jsonify({
            "error": "Could not enhance image"
        }), 400

    finally:

        if image is not None:
            image.close()

        gc.collect()


# =====================================
# AI BACKGROUND REMOVAL API
# =====================================

@app.post("/api/remove-background")
def remove_background():

    uploaded = request.files.get("image")

    if not uploaded:

        return jsonify({
            "error": "Image field required"
        }), 400

    source = None
    image = None
    result = None
    output = BytesIO()

    try:

        # Open uploaded image
        source = Image.open(uploaded.stream)

        # Correct orientation
        oriented = ImageOps.exif_transpose(source)

        try:

            # Convert image to RGB
            image = oriented.convert("RGB")

        finally:

            if oriented is not source:
                oriented.close()

        # Resize large images to reduce RAM usage
        image.thumbnail(
            (1024, 1024),
            Image.Resampling.LANCZOS
        )

        app.logger.info(
            "Starting background removal: %s",
            image.size
        )

        # Only one AI image is processed at a time
        with ai_lock:

            session = get_ai_session()

            result = remove(
                image,
                session=session
            )

        # Prepare transparent PNG
        result.save(
            output,
            format="PNG",
            optimize=True
        )

        output.seek(0)

        app.logger.info(
            "Background removal completed successfully."
        )

        return send_file(
            output,
            mimetype="image/png",
            download_name="background-removed.png"
        )

    except Exception:

        output.close()

        app.logger.exception(
            "Background removal failed"
        )

        return jsonify({
            "error": "Background removal failed"
        }), 500

    finally:

        if source is not None:
            source.close()

        if image is not None:
            image.close()

        if result is not None:
            result.close()

        gc.collect()


# =====================================
# FILE SIZE ERROR HANDLER
# =====================================

@app.errorhandler(413)
def file_too_large(error):

    return jsonify({
        "error": "Maximum image size is 15 MB"
    }), 413


# =====================================
# GENERAL ERROR HANDLER
# =====================================

@app.errorhandler(500)
def internal_server_error(error):

    return jsonify({
        "error": "Internal server error"
    }), 500


# =====================================
# START SERVER
# =====================================

if __name__ == "__main__":

    port = int(
        os.environ.get("PORT", 5000)
    )

    app.run(
        host="0.0.0.0",
        port=port,
        debug=False
    )