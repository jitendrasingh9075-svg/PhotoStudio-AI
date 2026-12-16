(() => {
    const $ = id => document.getElementById(id);

    const canvas = $("editorCanvas");
    const ctx = canvas.getContext("2d");

    const state = {
        image: null,
        name: "PhotoStudio",
        width: 0,
        height: 0,
        rotation: 0,
        flipH: false,
        flipV: false,
        brightness: 100,
        contrast: 100,
        saturation: 100,
        blur: 0,
        filter: "none",

backgroundColor: null,
backgroundImage: null,
eraserStrokes: [],
history: [],
        index: -1
    };

    let toastTimer;
    let cropping = false;
    let cropStart = null;
    let selection = null;
    let originalPhoto = null;
let eraserEnabled = false;
let activeEraserStroke = null;
    // -------------------------
    // MESSAGE
    // -------------------------

    function toast(message) {
        const box = $("toast");

        box.textContent = message;
        box.classList.add("show");

        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            box.classList.remove("show");
        }, 2500);
    }

    function needImage() {
        if (!state.image) {
            toast("Please open a photo first.");
            return false;
        }

        return true;
    }

    // -------------------------
    // HISTORY
    // -------------------------

    function snapshot() {
        return {
            image: state.image,
            name: state.name,
            width: state.width,
            height: state.height,
            rotation: state.rotation,
            flipH: state.flipH,
            flipV: state.flipV,
            brightness: state.brightness,
            contrast: state.contrast,
            saturation: state.saturation,
            blur: state.blur,
            filter: state.filter,
backgroundColor: state.backgroundColor,
backgroundImage: state.backgroundImage,

eraserStrokes: state.eraserStrokes.map(stroke => ({
    size: stroke.size,
    points: stroke.points.map(point => ({ ...point }))
}))
        };
    }

    function saveHistory() {
        if (!state.image) return;

        const current = snapshot();
        const previous = state.history[state.index];

        if (
            previous &&
            Object.keys(current).every(key => current[key] === previous[key])
        ) {
            return;
        }

        state.history = state.history.slice(0, state.index + 1);

        state.history.push(current);

        if (state.history.length > 30) {
            state.history.shift();
        }

        state.index = state.history.length - 1;

        updateHistoryButtons();
    }

    function updateHistoryButtons() {
        $("undoBtn").disabled = state.index <= 0;

        $("redoBtn").disabled =
            state.index >= state.history.length - 1;
    }

    function restoreHistory(item) {
        Object.assign(state, item);

        updateControls();
        render();

        updateHistoryButtons();
    }

    $("undoBtn").onclick = () => {
        if (state.index > 0) {
            state.index--;
            restoreHistory(state.history[state.index]);
        }
    };

    $("redoBtn").onclick = () => {
        if (state.index < state.history.length - 1) {
            state.index++;
            restoreHistory(state.history[state.index]);
        }
    };
// =========================
// ERASER CONTROLS
// =========================

$("eraserToggle").onclick = () => {

    if (!needImage()) return;

    if (cropping) {
        cancelCrop();
    }

    eraserEnabled = !eraserEnabled;

    $("eraserToggle").textContent = eraserEnabled
        ? "❌ Disable Eraser"
        : "🖌️ Enable Eraser";

    canvas.classList.toggle("eraser-active", eraserEnabled);

    toast(eraserEnabled
        ? "Eraser enabled. Drag on the photo."
        : "Eraser disabled.");
};


// BRUSH SIZE

$("eraserSize").oninput = () => {
    $("eraserSizeVal").textContent =
        $("eraserSize").value + "px";
};


// UNDO ERASER

$("eraserUndo").onclick = () => {

    if (!state.eraserStrokes.length) return;

    state.eraserStrokes.pop();

    render();
    saveHistory();

    $("eraserUndo").disabled =
        state.eraserStrokes.length === 0;

    toast("Last eraser stroke undone.");
};


// GET ERASER POSITION

function getEraserPoint(event) {

    const rect = canvas.getBoundingClientRect();

    return {
        x: (event.clientX - rect.left) * canvas.width / rect.width,
        y: (event.clientY - rect.top) * canvas.height / rect.height
    };
}


// START ERASING

canvas.addEventListener("pointerdown", event => {

    if (!eraserEnabled || !state.image) return;

    event.preventDefault();

    activeEraserStroke = {
        size: Number($("eraserSize").value),
        points: [getEraserPoint(event)]
    };

    canvas.setPointerCapture(event.pointerId);

    render();
});


// MOVE ERASER

canvas.addEventListener("pointermove", event => {

    if (!activeEraserStroke) return;

    event.preventDefault();

    activeEraserStroke.points.push(getEraserPoint(event));

    render();
});


// FINISH ERASING

function finishEraserStroke() {

    if (!activeEraserStroke) return;

    state.eraserStrokes.push(activeEraserStroke);

    activeEraserStroke = null;

    render();
    saveHistory();

    $("eraserUndo").disabled = false;
}


canvas.addEventListener("pointerup", finishEraserStroke);

canvas.addEventListener("pointercancel", finishEraserStroke);
    // -------------------------
    // CONTROLS
    // -------------------------

    function updateControls() {
        ["brightness", "contrast", "saturation", "blur"].forEach(key => {
            $(key).value = state[key];

            $(key + "Val").value =
                state[key] + (key === "blur" ? "px" : "%");
        });

        $("resizeWidth").value = state.width || "";
        $("resizeHeight").value = state.height || "";
    }
// -------------------------
// BACKGROUND STUDIO
// -------------------------

function drawBackground(context, width, height) {

    if (state.backgroundColor) {
        context.fillStyle = state.backgroundColor;
        context.fillRect(0, 0, width, height);
    }

    else if (state.backgroundImage) {

        const image = state.backgroundImage;

        const scale = Math.max(
            width / image.width,
            height / image.height
        );

        const drawWidth = image.width * scale;
        const drawHeight = image.height * scale;

        const x = (width - drawWidth) / 2;
        const y = (height - drawHeight) / 2;

        context.drawImage(
            image,
            x,
            y,
            drawWidth,
            drawHeight
        );
    }
}
    // -------------------------
    // RENDER IMAGE
    // -------------------------

    // -------------------------
// ERASER DRAW FUNCTION
// -------------------------

function drawEraserStroke(context, stroke) {
    if (!stroke.points.length) return;

    context.save();

    context.globalCompositeOperation = "destination-out";
    context.lineWidth = stroke.size * 2;
    context.lineCap = "round";
    context.lineJoin = "round";

    const points = stroke.points;

    context.beginPath();

    if (points.length === 1) {
        context.arc(
            points[0].x,
            points[0].y,
            stroke.size,
            0,
            Math.PI * 2
        );

        context.fill();
    } else {
        context.moveTo(points[0].x, points[0].y);

        for (let i = 1; i < points.length; i++) {
            context.lineTo(points[i].x, points[i].y);
        }

        context.stroke();
    }

    context.restore();
}


// -------------------------
// RENDER IMAGE
// -------------------------

function render(original = false) {

    if (!state.image) return;

    const width =
        state.rotation % 180 === 0
            ? state.width
            : state.height;

    const height =
        state.rotation % 180 === 0
            ? state.height
            : state.width;

    canvas.width = width;
    canvas.height = height;

    ctx.clearRect(0, 0, width, height);

    // Draw background first
    drawBackground(ctx, width, height);

    // Create separate transparent photo layer
    const photoLayer = document.createElement("canvas");

    photoLayer.width = width;
    photoLayer.height = height;

    const photoCtx = photoLayer.getContext("2d");

    photoCtx.save();

    photoCtx.translate(width / 2, height / 2);

    photoCtx.rotate(state.rotation * Math.PI / 180);

    photoCtx.scale(
        state.flipH ? -1 : 1,
        state.flipV ? -1 : 1
    );

    let filter = "";

    if (!original) {
        filter =
            `brightness(${state.brightness}%) ` +
            `contrast(${state.contrast}%) ` +
            `saturate(${state.saturation}%) ` +
            `blur(${state.blur}px) ` +
            (state.filter === "none" ? "" : state.filter);
    }

    photoCtx.filter = original ? "none" : filter;

    photoCtx.drawImage(
        state.image,
        -state.width / 2,
        -state.height / 2,
        state.width,
        state.height
    );

    photoCtx.restore();

    // Erase only the photo layer
    if (!original) {

        state.eraserStrokes.forEach(stroke => {
            drawEraserStroke(photoCtx, stroke);
        });

        if (activeEraserStroke) {
            drawEraserStroke(photoCtx, activeEraserStroke);
        }
    }

    // Combine photo with background
    ctx.drawImage(photoLayer, 0, 0);

    $("canvasWrap").hidden = false;
    $("emptyState").hidden = true;

    $("imageInfo").textContent =
        `${width} × ${height} px`;

    [
        "downloadBtn",
        "resetBtn",
        "compareBtn",
        "removeBgBtn"
    ].forEach(id => {
        $(id).disabled = false;
    });
}

// Apply manual eraser strokes


    // -------------------------
    // OPEN IMAGE
    // -------------------------

    function openImage(file) {
        if (!file || !file.type.startsWith("image/")) {
            toast("Please choose a valid image.");
            return;
        }

        if (file.size > 25 * 1024 * 1024) {
            toast("Image must be below 25 MB.");
            return;
        }

        const url = URL.createObjectURL(file);
        const image = new Image();

        image.onload = () => {
            state.image = image;

            originalPhoto = {
                image: image,
                width: image.naturalWidth,
                height: image.naturalHeight
            };

            state.name = file.name.replace(/\.[^.]+$/, "");

            state.width = image.naturalWidth;
            state.height = image.naturalHeight;

            state.rotation = 0;
            state.flipH = false;
            state.flipV = false;

            state.brightness = 100;
            state.contrast = 100;
            state.saturation = 100;
            state.blur = 0;
            state.filter = "none";

            state.history = [];
            state.index = -1;

            updateControls();
            render();
            saveHistory();

            URL.revokeObjectURL(url);

            toast("Photo loaded successfully.");
        };

        image.onerror = () => {
            URL.revokeObjectURL(url);
            toast("Could not open this image.");
        };

        image.src = url;
    }

   // OPEN PHOTO BUTTON
$("openImageBtn").addEventListener("click", () => {
    $("fileInput").click();
});

// EMPTY STATE OPEN BUTTON
$("emptyOpenBtn").addEventListener("click", () => {
    $("fileInput").click();
});

    $("fileInput").onchange = event => {
        if (event.target.files[0]) {
            openImage(event.target.files[0]);
        }

        event.target.value = "";
    };

    // -------------------------
    // BRIGHTNESS / CONTRAST
    // -------------------------

    ["brightness", "contrast", "saturation", "blur"].forEach(key => {
        $(key).oninput = () => {
            if (!needImage()) return;

            state[key] = Number($(key).value);

            updateControls();
            render();
        };

        $(key).onchange = saveHistory;
    });

    // -------------------------
    // ADVANCED PHOTO FILTERS
    // -------------------------

    const filterPresets = [
        { name: "Original", value: "none" },
        { name: "Grayscale", value: "grayscale(1)" },
        { name: "Black & White", value: "grayscale(1) contrast(1.35)" },
        { name: "Sepia", value: "sepia(0.85)" },
        { name: "Vintage", value: "sepia(0.4) contrast(1.1) saturate(0.85)" },
        { name: "Retro", value: "sepia(0.3) saturate(1.5) contrast(1.1)" },
        { name: "Cinematic", value: "contrast(1.3) saturate(0.85)" },
        { name: "Warm Glow", value: "sepia(0.2) saturate(1.3) brightness(1.08)" },
        { name: "Cool Tone", value: "hue-rotate(15deg) saturate(0.9)" },
        { name: "Vivid", value: "saturate(1.7) contrast(1.1)" },
        { name: "Dramatic", value: "contrast(1.5) saturate(1.1)" },
        { name: "Golden", value: "sepia(0.3) saturate(1.5) brightness(1.08)" },
        { name: "Emerald", value: "hue-rotate(90deg) saturate(1.3)" },
        { name: "Soft", value: "brightness(1.08) contrast(0.9) saturate(0.9)" },
        { name: "Matte", value: "contrast(0.85) brightness(1.08) saturate(0.85)" },
        { name: "Fade", value: "contrast(0.8) brightness(1.1) saturate(0.8)" },
        { name: "Noir", value: "grayscale(1) contrast(1.6)" },
        { name: "Pastel", value: "saturate(0.7) brightness(1.15) contrast(0.9)" },
        { name: "Ocean", value: "hue-rotate(180deg) saturate(1.2)" },
        { name: "Autumn", value: "sepia(0.25) saturate(1.4) hue-rotate(-10deg)" }
    ];

    const existingFilterButtons = Array.from(
        document.querySelectorAll("[data-filter]")
    );

    const filterContainer = existingFilterButtons.length
        ? existingFilterButtons[0].parentElement
        : null;

    if (filterContainer) {
        const existingValues = new Set(
            existingFilterButtons.map(button => button.dataset.filter)
        );

        filterPresets.forEach(filter => {
            if (existingValues.has(filter.value)) return;

            const button = document.createElement("button");
            button.type = "button";
            button.className = existingFilterButtons[0].className;
            button.textContent = filter.name;
            button.dataset.filter = filter.value;

            filterContainer.appendChild(button);
        });
    }

    document.querySelectorAll("[data-filter]").forEach(button => {
        button.addEventListener("click", () => {
            if (!needImage()) return;

            state.filter = button.dataset.filter;

            render();
            saveHistory();

            toast(button.textContent.trim() + " filter applied.");
        });
    });
    // =========================
// BACKGROUND STUDIO EVENTS
// =========================

// PRESET BACKGROUND COLORS

document.querySelectorAll("[data-bg-color]").forEach(button => {

    button.addEventListener("click", () => {

        if (!needImage()) return;

        state.backgroundColor = button.dataset.bgColor;
        state.backgroundImage = null;

        render();
        saveHistory();

        toast("Background color applied.");
    });

});


// CUSTOM COLOR

$("customBgColor").addEventListener("input", event => {

    if (!needImage()) return;

    state.backgroundColor = event.target.value;
    state.backgroundImage = null;

    render();
});

$("customBgColor").addEventListener("change", saveHistory);
// ================================
// UPLOAD BACKGROUND IMAGE
// ================================

$("backgroundImageInput").addEventListener("change", event => {

    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
        toast("Please select a valid image.");
        return;
    }

    const imageUrl = URL.createObjectURL(file);
    const background = new Image();

    background.onload = () => {

        // Set uploaded background
        state.backgroundImage = background;

        // Remove selected background color
        state.backgroundColor = null;

        // Update canvas
        render();

        // Save history
        saveHistory();

        URL.revokeObjectURL(imageUrl);

        toast("Background image applied successfully!");

    };

    background.onerror = () => {

        URL.revokeObjectURL(imageUrl);

        toast("Could not load background image.");

    };

    background.src = imageUrl;

    event.target.value = "";

});

// RESET BACKGROUND

$("resetBackground").addEventListener("click", () => {

    if (!needImage()) return;

    state.backgroundColor = null;
    state.backgroundImage = null;

    render();
    saveHistory();

    toast("Background reset successfully.");
});
        // -------------------------
    // ROTATE AND FLIP
    // -------------------------

    function change(key, value) {
        if (!needImage()) return;

        state[key] = value;

        render();
        saveHistory();
    }

    $("rotateLeft").onclick = () => {
        change("rotation", (state.rotation + 270) % 360);
    };

    $("rotateRight").onclick = () => {
        change("rotation", (state.rotation + 90) % 360);
    };

    $("flipH").onclick = () => {
        change("flipH", !state.flipH);
    };

    $("flipV").onclick = () => {
        change("flipV", !state.flipV);
    };

    // -------------------------
    // RESIZE
    // -------------------------

    const widthInput = $("resizeWidth");
    const heightInput = $("resizeHeight");
    const ratioCheckbox = $("keepRatio");

    let lastEditedDimension = "width";

    function updateResizeHeight() {
        lastEditedDimension = "width";

        if (!state.image || !ratioCheckbox.checked) return;

        const width = Number(widthInput.value);

        if (width > 0) {
            heightInput.value = Math.round(
                width * state.height / state.width
            );
        }
    }

    function updateResizeWidth() {
        lastEditedDimension = "height";

        if (!state.image || !ratioCheckbox.checked) return;

        const height = Number(heightInput.value);

        if (height > 0) {
            widthInput.value = Math.round(
                height * state.width / state.height
            );
        }
    }

    widthInput.addEventListener("input", updateResizeHeight);
    heightInput.addEventListener("input", updateResizeWidth);

    $("applyResize").onclick = () => {
        if (!needImage()) return;

        let width = Number(widthInput.value);
        let height = Number(heightInput.value);

        if (
            !Number.isInteger(width) ||
            !Number.isInteger(height) ||
            width < 1 ||
            height < 1
        ) {
            toast("Enter valid width and height.");
            return;
        }

        if (ratioCheckbox.checked) {
            if (lastEditedDimension === "width") {
                height = Math.round(
                    width * state.height / state.width
                );
            } else {
                width = Math.round(
                    height * state.width / state.height
                );
            }
        }

        if (width > 6000 || height > 6000) {
            toast("Maximum size is 6000 × 6000.");
            return;
        }

        state.width = width;
        state.height = height;

        updateControls();
        render();
        saveHistory();

        toast(`Resize applied: ${width} × ${height}`);
    };
        // -------------------------
    // CROP TOOL
    // -------------------------

    function getEffectiveCropRatio() {
        const output = $("cropOutputSize").value;

        if (output && output !== "original") {
            const dimensions = output.split("x").map(Number);
            return dimensions[0] / dimensions[1];
        }

        const selectedRatio = $("cropRatio").value;

        return selectedRatio === "free"
            ? null
            : Number(selectedRatio);
    }

    // START CROP

    $("startCrop").onclick = () => {
        if (!needImage()) return;

        cropping = true;
        cropStart = null;
        selection = null;

        $("cropBox").hidden = true;
        $("applyCrop").disabled = true;
        $("cancelCrop").disabled = false;

        $("dropZone").classList.add("crop-active");

        toast("Drag on the photo to select crop area.");
    };

    // GET MOUSE POSITION

    function getPoint(event) {
        const rect = canvas.getBoundingClientRect();

        return {
            x: Math.max(
                0,
                Math.min(rect.width, event.clientX - rect.left)
            ),

            y: Math.max(
                0,
                Math.min(rect.height, event.clientY - rect.top)
            )
        };
    }

    // DRAW CROP BOX

    function drawCropBox(startPoint, endPoint) {
        const rect = canvas.getBoundingClientRect();

        let width = Math.abs(endPoint.x - startPoint.x);
        let height = Math.abs(endPoint.y - startPoint.y);

        const ratio = getEffectiveCropRatio();

        if (ratio && width > 0 && height > 0) {
            if (width / height > ratio) {
                width = height * ratio;
            } else {
                height = width / ratio;
            }
        }

        width = Math.min(width, rect.width);
        height = Math.min(height, rect.height);

        let left = endPoint.x >= startPoint.x
            ? startPoint.x
            : startPoint.x - width;

        let top = endPoint.y >= startPoint.y
            ? startPoint.y
            : startPoint.y - height;

        left = Math.max(
            0,
            Math.min(left, rect.width - width)
        );

        top = Math.max(
            0,
            Math.min(top, rect.height - height)
        );

        const box = $("cropBox");

        box.hidden = false;

        box.style.left = left + "px";
        box.style.top = top + "px";
        box.style.width = width + "px";
        box.style.height = height + "px";

        selection = {
            left,
            top,
            width,
            height,
            rect
        };
    }

    // MOUSE EVENTS

    canvas.addEventListener("pointerdown", event => {
        if (!cropping) return;

        event.preventDefault();

        cropStart = getPoint(event);

        canvas.setPointerCapture(event.pointerId);

        drawCropBox(cropStart, cropStart);
    });

    canvas.addEventListener("pointermove", event => {
        if (!cropping || !cropStart) return;

        drawCropBox(cropStart, getPoint(event));
    });

    canvas.addEventListener("pointerup", event => {
        if (!cropping || !cropStart) return;

        drawCropBox(cropStart, getPoint(event));

        cropStart = null;

        if (
            selection &&
            selection.width > 5 &&
            selection.height > 5
        ) {
            $("applyCrop").disabled = false;

            toast("Crop area selected. Click Apply selected crop.");
        } else {
            selection = null;

            $("cropBox").hidden = true;
            $("applyCrop").disabled = true;

            toast("Select a larger crop area.");
        }
    });

    canvas.addEventListener("pointercancel", () => {
        cropStart = null;
    });

    // CANCEL CROP

    function cancelCrop() {
        cropping = false;
        cropStart = null;
        selection = null;

        $("cropBox").hidden = true;

        $("applyCrop").disabled = true;
        $("cancelCrop").disabled = true;

        $("dropZone").classList.remove("crop-active");
    }

    $("cancelCrop").onclick = cancelCrop;

    // APPLY CROP + RESIZE

    $("applyCrop").onclick = () => {
        if (!needImage() || !selection) {
            toast("Select a crop area first.");
            return;
        }

        const rect = selection.rect;

        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;

        const sx = Math.max(
            0,
            Math.round(selection.left * scaleX)
        );

        const sy = Math.max(
            0,
            Math.round(selection.top * scaleY)
        );

        const sw = Math.min(
            canvas.width - sx,
            Math.max(
                1,
                Math.round(selection.width * scaleX)
            )
        );

        const sh = Math.min(
            canvas.height - sy,
            Math.max(
                1,
                Math.round(selection.height * scaleY)
            )
        );

        // OUTPUT SIZE

        let outputWidth = sw;
        let outputHeight = sh;

        const output = $("cropOutputSize").value;

        if (output && output !== "original") {
            const dimensions = output.split("x").map(Number);

            outputWidth = dimensions[0];
            outputHeight = dimensions[1];
        }

        if (
            !outputWidth ||
            !outputHeight ||
            outputWidth > 6000 ||
            outputHeight > 6000
        ) {
            toast("Invalid output size.");
            return;
        }

        // CREATE NEW IMAGE

        const cropCanvas = document.createElement("canvas");

        cropCanvas.width = outputWidth;
        cropCanvas.height = outputHeight;

        const cropContext = cropCanvas.getContext("2d");

        cropContext.imageSmoothingEnabled = true;
        cropContext.imageSmoothingQuality = "high";

        cropContext.drawImage(
            canvas,
            sx,
            sy,
            sw,
            sh,
            0,
            0,
            outputWidth,
            outputHeight
        );

        const image = new Image();

        image.onload = () => {
            saveHistory();

            state.image = image;

            state.width = outputWidth;
            state.height = outputHeight;

            state.rotation = 0;

            state.flipH = false;
            state.flipV = false;

            state.brightness = 100;
            state.contrast = 100;
            state.saturation = 100;

            state.blur = 0;
            state.filter = "none";

            cancelCrop();

            updateControls();
            render();
            saveHistory();

            toast(
                `Crop and Resize applied: ${outputWidth} × ${outputHeight}`
            );
        };

        image.onerror = () => {
            toast("Could not create cropped image.");
        };

        image.src = cropCanvas.toDataURL("image/png");
    };

    // -------------------------
    // AUTOMATIC OUTPUT RESIZE
    // -------------------------

    $("cropOutputSize").addEventListener("change", () => {
        if (!needImage()) return;

        const output = $("cropOutputSize").value;

        // RESTORE ORIGINAL PHOTO

        if (output === "original") {
            if (!originalPhoto) {
                toast("Original photo not available.");
                return;
            }

            saveHistory();

            state.image = originalPhoto.image;
            state.width = originalPhoto.width;
            state.height = originalPhoto.height;

            state.rotation = 0;
            state.flipH = false;
            state.flipV = false;

            state.brightness = 100;
            state.contrast = 100;
            state.saturation = 100;
            state.blur = 0;
            state.filter = "none";

            cancelCrop();

            updateControls();
            render();
            saveHistory();

            toast(
                `Original size restored: ${originalPhoto.width} × ${originalPhoto.height}`
            );

            return;
        }

        const [targetWidth, targetHeight] =
            output.split("x").map(Number);

        const mode = $("resizeMode").value;

        if (
            targetWidth < 1 ||
            targetHeight < 1 ||
            targetWidth > 6000 ||
            targetHeight > 6000
        ) {
            toast("Invalid output size.");
            return;
        }

        const sourceWidth = canvas.width;
        const sourceHeight = canvas.height;

        const outputCanvas = document.createElement("canvas");

        outputCanvas.width = targetWidth;
        outputCanvas.height = targetHeight;

        const outputCtx = outputCanvas.getContext("2d");

        outputCtx.imageSmoothingEnabled = true;
        outputCtx.imageSmoothingQuality = "high";

        if (mode === "center") {

            // AUTO CENTER CROP

            const targetRatio = targetWidth / targetHeight;
            const sourceRatio = sourceWidth / sourceHeight;

            let sx = 0;
            let sy = 0;
            let sw = sourceWidth;
            let sh = sourceHeight;

            if (sourceRatio > targetRatio) {
                sw = sourceHeight * targetRatio;
                sx = (sourceWidth - sw) / 2;
            } else {
                sh = sourceWidth / targetRatio;
                sy = (sourceHeight - sh) / 2;
            }

            outputCtx.drawImage(
                canvas,
                sx, sy, sw, sh,
                0, 0, targetWidth, targetHeight
            );

        } else {

            // FIT FULL PHOTO

            const scale = Math.min(
                targetWidth / sourceWidth,
                targetHeight / sourceHeight
            );

            const drawWidth = sourceWidth * scale;
            const drawHeight = sourceHeight * scale;

            const x = (targetWidth - drawWidth) / 2;
            const y = (targetHeight - drawHeight) / 2;

            outputCtx.drawImage(
                canvas,
                0, 0, sourceWidth, sourceHeight,
                x, y, drawWidth, drawHeight
            );
        }

        const image = new Image();

        image.onload = () => {
            saveHistory();

            state.image = image;

            state.width = targetWidth;
            state.height = targetHeight;

            state.rotation = 0;
            state.flipH = false;
            state.flipV = false;

            state.brightness = 100;
            state.contrast = 100;
            state.saturation = 100;
            state.blur = 0;
            state.filter = "none";

            cancelCrop();

            updateControls();
            render();
            saveHistory();

            toast(
                `Automatic resize successful: ${targetWidth} × ${targetHeight}`
            );
        };

        image.src = outputCanvas.toDataURL("image/png");
    });
        // -------------------------
    // BASIC ENHANCE
    // -------------------------

    $("enhanceBtn").onclick = () => {
        if (!needImage()) return;

        state.brightness = 104;
        state.contrast = 114;
        state.saturation = 108;
        state.blur = 0;
        state.filter = "none";

        updateControls();
        render();
        saveHistory();

        toast("Basic enhancement applied. Not AI.");
    };

    // -------------------------
   // ================================
// AI BACKGROUND REMOVAL
// Browser Based - No API Key
// ================================

// BACKGROUND REMOVAL - PYTHON AI BACKEND

$("removeBgBtn").onclick = async () => {

    if (!needImage()) return;

    const button = $("removeBgBtn");
    const oldText = button.textContent;

    button.disabled = true;
    button.textContent = "Preparing Image...";

    let resultUrl = null;

    try {

        // Prepare image from editor canvas
        const inputBlob = await new Promise((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) resolve(blob);
                else reject(new Error("Could not prepare image"));
            }, "image/png");
        });

        const formData = new FormData();
        formData.append("image", inputBlob, "photo.png");

        button.textContent = "Removing Background...";

        // Send image to Python server
        const response = await fetch(
            "https://photostudio-ai-1.onrender.com/api/remove-background",
            {
                method: "POST",
                body: formData
            }
        );

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(
                errorData.error || "Background removal failed"
            );
        }

        const resultBlob = await response.blob();

        if (!resultBlob.size) {
            throw new Error("Empty image received");
        }

        resultUrl = URL.createObjectURL(resultBlob);

        const image = new Image();

        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = reject;
            image.src = resultUrl;
        });

        saveHistory();

        state.image = image;
        state.width = image.naturalWidth;
        state.height = image.naturalHeight;

        state.rotation = 0;
        state.flipH = false;
        state.flipV = false;

        state.brightness = 100;
        state.contrast = 100;
        state.saturation = 100;
        state.blur = 0;
        state.filter = "none";

        state.backgroundColor = null;
        state.backgroundImage = null;

        updateControls();
        render();
        saveHistory();

        toast("Background removed successfully!");

    } catch (error) {

        console.error("Background Removal Error:", error);
        toast(error.message || "Background removal failed");

    } finally {

        if (resultUrl) {
            URL.revokeObjectURL(resultUrl);
        }

        button.disabled = false;
        button.textContent = oldText;
    }
};
// BACKGROUND REMOVAL - PYTHON AI BACKEND

$("removeBgBtn").onclick = async () => {

    if (!needImage()) return;

    const button = $("removeBgBtn");
    const oldText = button.textContent;

    button.disabled = true;
    button.textContent = "Preparing Image...";

    let resultUrl = null;

    try {
        const inputBlob = await new Promise((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) resolve(blob);
                else reject(new Error("Could not prepare image"));
            }, "image/png");
        });

        const formData = new FormData();
        formData.append("image", inputBlob, "photo.png");

        button.textContent = "Removing Background...";

        const response = await fetch(
            "http://10.197.185.212:5000/api/remove-background",
            {
                method: "POST",
                body: formData
            }
        );

        if (!response.ok) {
            let message = "Background removal failed";
            try {
                const data = await response.json();
                message = data.error || message;
            } catch (_) {}
            throw new Error(message);
        }

        const resultBlob = await response.blob();

        if (!resultBlob.size) {
            throw new Error("Empty image received");
        }

        resultUrl = URL.createObjectURL(resultBlob);

        const image = new Image();

        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(
                new Error("Could not load processed image")
            );
            image.src = resultUrl;
        });

        saveHistory();

        state.image = image;
        state.width = image.naturalWidth;
        state.height = image.naturalHeight;

        state.rotation = 0;
        state.flipH = false;
        state.flipV = false;

        state.brightness = 100;
        state.contrast = 100;
        state.saturation = 100;
        state.blur = 0;
        state.filter = "none";

        state.backgroundColor = null;
        state.backgroundImage = null;

        updateControls();
        render();
        saveHistory();

        toast("Background removed successfully!");

    } catch (error) {
        console.error("Background Removal Error:", error);
        toast(error.message || "Background removal failed");

    } finally {
        if (resultUrl) URL.revokeObjectURL(resultUrl);

        button.disabled = false;
        button.textContent = oldText;
    }
};
    // -------------------------
    // RESET
    // -------------------------

    $("resetBtn").onclick = () => {
        if (!needImage()) return;

        if (originalPhoto) {
            state.image = originalPhoto.image;
            state.width = originalPhoto.width;
            state.height = originalPhoto.height;
        }

        state.rotation = 0;
        state.flipH = false;
        state.flipV = false;

        state.brightness = 100;
        state.contrast = 100;
        state.saturation = 100;
        state.blur = 0;
        state.filter = "none";

        cancelCrop();

        updateControls();
        render();
        saveHistory();

        toast("Photo reset successfully.");
    };

    // -------------------------
    // BEFORE / AFTER
    // -------------------------

    $("compareBtn").onclick = () => {
        if (!needImage()) return;

        const button = $("compareBtn");

        if (button.dataset.before === "1") {
            render();

            button.dataset.before = "0";
            button.textContent = "Before / After";

            $("compareLabel").hidden = true;

        } else {
            render(true);

            button.dataset.before = "1";
            button.textContent = "Show edited";

            $("compareLabel").hidden = false;
        }
    };

    // -------------------------
    // -------------------------
// ADVANCED DOWNLOAD / EXPORT
// -------------------------

$("downloadBtn").onclick = () => {

    if (!needImage()) return;

    const width =
        state.rotation % 180 === 0
            ? state.width
            : state.height;

    const height =
        state.rotation % 180 === 0
            ? state.height
            : state.width;

    const output = document.createElement("canvas");

    output.width = width;
    output.height = height;

    const outputCtx = output.getContext("2d");

    const format = $("exportFormat").value;
    const quality = Number($("exportQuality").value) / 100;

    let fileName = $("exportFileName").value.trim();

    if (!fileName) {
        fileName = "PhotoStudio-edited";
    }

    // JPEG needs a solid background
    if (format === "jpeg") {
        outputCtx.fillStyle = "#ffffff";
        outputCtx.fillRect(0, 0, width, height);
    }

    // Apply selected background
    drawBackground(outputCtx, width, height);

    // Create transparent photo layer
    const photoLayer = document.createElement("canvas");

    photoLayer.width = width;
    photoLayer.height = height;

    const photoCtx = photoLayer.getContext("2d");

    photoCtx.save();

    photoCtx.translate(width / 2, height / 2);

    photoCtx.rotate(state.rotation * Math.PI / 180);

    photoCtx.scale(
        state.flipH ? -1 : 1,
        state.flipV ? -1 : 1
    );

    photoCtx.filter =
        `brightness(${state.brightness}%) ` +
        `contrast(${state.contrast}%) ` +
        `saturate(${state.saturation}%) ` +
        `blur(${state.blur}px) ` +
        (state.filter === "none" ? "" : state.filter);

    photoCtx.drawImage(
        state.image,
        -state.width / 2,
        -state.height / 2,
        state.width,
        state.height
    );

    photoCtx.restore();

    // Apply Eraser strokes
    state.eraserStrokes.forEach(stroke => {
        drawEraserStroke(photoCtx, stroke);
    });

    // Combine photo with background
    outputCtx.drawImage(photoLayer, 0, 0);

    const mimeType =
        format === "jpeg" ? "image/jpeg" : "image/png";

    const extension =
        format === "jpeg" ? "jpg" : "png";

    output.toBlob(blob => {

        if (!blob) {
            toast("Export failed. Please try again.");
            return;
        }

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.download = fileName + "." + extension;
        link.href = url;

        link.click();

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 1000);

        toast("Photo exported successfully!");

    }, mimeType, quality);
};
    // -------------------------
    // EXPORT QUALITY
    // -------------------------

    $("exportQuality").addEventListener("input", () => {
        $("exportQualityVal").textContent =
            $("exportQuality").value + "%";
    });

    // -------------------------
    // INITIALIZE
    // -------------------------

    updateHistoryButtons();

})();