import os
from io import BytesIO

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from PIL import Image, ImageEnhance, ImageOps
from rembg import remove

app = Flask(__name__)

app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024

# Configure allowed frontend origins through environment variable.
allowed_origins = os.environ.get("FRONTEND_ORIGIN", "*").split(",")

CORS(app, resources={
    r"/api/*": {"origins": allowed_origins}
})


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

    try:
        source = Image.open(uploaded.stream)
        source.verify()

        uploaded.stream.seek(0)

        input_bytes = uploaded.stream.read()

        output_bytes = remove(input_bytes)

        output = BytesIO(output_bytes)
        output.seek(0)

        return send_file(
            output,
            mimetype="image/png",
            download_name="background-removed.png"
        )

    except Exception:
        app.logger.exception("Background removal failed")

        return jsonify({
            "error": "Could not process this image."
        }), 400


@app.errorhandler(413)
def file_too_large(error):
    return jsonify({
        "error": "Image is too large. Maximum size is 15 MB."
    }), 413


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)