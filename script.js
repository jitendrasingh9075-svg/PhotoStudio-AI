(() => {
    const $ = id => document.getElementById(id);

    const canvas = $("editorCanvas");
    const ctx = canvas.getContext("2d");
    // EDITOR STATE
const state = {
    image: null,
    name: "",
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
// ERASER VARIABLES
let eraserEnabled = false;
let activeEraserStroke = null;

// CROP VARIABLES
let cropping = false;
let cropStart = null;
let selection = null;
// ZOOM SETTINGS
let zoomLevel = 1;

function updateZoom() {
    const wrap = $("canvasWrap");
    const area = $("dropZone");

    if (!canvas.width || !canvas.height) return;

    const availableWidth = area.clientWidth - 40;
    const availableHeight = Math.min(
        area.clientHeight - 40,
        window.innerHeight * 0.55
    );

    const fitScale = Math.min(
        availableWidth / canvas.width,
        availableHeight / canvas.height,
        1
    );

    const scale = fitScale * zoomLevel;

    const displayWidth = canvas.width * scale;
    const displayHeight = canvas.height * scale;

    wrap.style.width = `${displayWidth}px`;
    wrap.style.height = `${displayHeight}px`;

    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;
    canvas.style.maxWidth = "none";
    canvas.style.maxHeight = "none";

    $("zoomValue").textContent =
        `${Math.round(zoomLevel * 100)}%`;
}
$("zoomIn").addEventListener("click", () => {
    zoomLevel += 0.1;
    updateZoom();
});

$("zoomOut").addEventListener("click", () => {
    zoomLevel = Math.max(zoomLevel - 0.1, 0.1);
    updateZoom();
});

$("zoomReset").addEventListener("click", () => {
    zoomLevel = 1;
    updateZoom();
});

window.addEventListener("resize", () => {
    if (canvas.width && canvas.height) {
        updateZoom();
    }
});
// PHOTO DRAG / MOVE
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let scrollStartLeft = 0;
let scrollStartTop = 0;

canvas.addEventListener("mousedown", (event) => {
    isDragging = true;

    dragStartX = event.clientX;
    dragStartY = event.clientY;

    scrollStartLeft = $("canvasWrap").scrollLeft;
    scrollStartTop = $("canvasWrap").scrollTop;

    event.preventDefault();
});

window.addEventListener("mousemove", (event) => {
    if (!isDragging) return;

    $("canvasWrap").scrollLeft =
        scrollStartLeft - (event.clientX - dragStartX);

    $("canvasWrap").scrollTop =
        scrollStartTop - (event.clientY - dragStartY);
});

window.addEventListener("mouseup", () => {
    isDragging = false;
});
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

  function updateCropSelection(point) {
    let dx = point.x - cropStart.x;
    let dy = point.y - cropStart.y;

    let width = Math.abs(dx);
    let height = Math.abs(dy);

    const ratioValue = $("cropRatio").value;
const ratio = ratioValue === "free" ? null : Number(ratioValue);

    if (ratio > 0) {
        if (width / Math.max(height, 1) > ratio) {
            height = width / ratio;
        } else {
            width = height * ratio;
        }
    }

    selection = {
        x: dx < 0 ? cropStart.x - width : cropStart.x,
        y: dy < 0 ? cropStart.y - height : cropStart.y,
        width,
        height
    };

    const box = $("cropBox");
    const rect = canvas.getBoundingClientRect();

    box.hidden = false;

    box.style.left = (selection.x * rect.width / canvas.width) + "px";
    box.style.top = (selection.y * rect.height / canvas.height) + "px";
    box.style.width = (width * rect.width / canvas.width) + "px";
    box.style.height = (height * rect.height / canvas.height) + "px";
}

// AUTO SELECT OUTPUT SIZE

const cropRatioSelect = $("cropRatio");
const cropOutputSelect = $("cropOutputSize");

if (cropRatioSelect && cropOutputSelect) {
    cropRatioSelect.addEventListener("change", function () {
        const sizeMap = {
            "1": "1080x1080",
            ".8": "1080x1350",
            ".666667": "1080x1620",
            "1.777778": "1920x1080"
        };

        cropOutputSelect.value =
            sizeMap[this.value] || "original";
    });
}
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
            state.backgroundColor = null;
            state.backgroundImage = null;
            state.eraserStrokes = [];

            $("eraserUndo").disabled = true;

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

    // UPLOAD BACKGROUND IMAGE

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
            state.backgroundImage = background;
            state.backgroundColor = null;

            render();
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
$("startCrop").onclick = () => {
    if (!needImage()) return;

    if (eraserEnabled) {
        eraserEnabled = false;
        $("eraserToggle").textContent = "🖌️ Enable Eraser";
        canvas.classList.remove("eraser-active");
    }

    cropping = true;
    selection = null;
    cropStart = null;

    $("dropZone").classList.add("crop-active");

    $("startCrop").textContent = "Crop Mode Active";
    $("applyCrop").disabled = true;
    $("cancelCrop").disabled = false;

    toast("Drag on the photo to select crop area.");
};

    function cancelCrop() {
    cropping = false;
    cropStart = null;
    selection = null;
$("cropBox").hidden = true;
    $("dropZone").classList.remove("crop-active");

    $("startCrop").textContent = "✂ Select crop area";
    $("applyCrop").disabled = true;
    $("cancelCrop").disabled = true;

    render();
}
const cancelCropBtn = $("cancelCrop");

if (cancelCropBtn) {
    cancelCropBtn.onclick = () => {
        cancelCrop();
    };
}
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
    updateZoom();

    ctx.clearRect(0, 0, width, height);

    drawBackground(ctx, width, height);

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

    if (!original) {
        state.eraserStrokes.forEach(stroke => {
            drawEraserStroke(photoCtx, stroke);
        });

        if (activeEraserStroke) {
            drawEraserStroke(photoCtx, activeEraserStroke);
        }
    }

    ctx.drawImage(photoLayer, 0, 0);

    $("canvasWrap").hidden = false;
    updateZoom();
    canvas.style.display = "block";
canvas.style.visibility = "visible";
$("canvasWrap").style.display = "block";
$("canvasWrap").style.visibility = "visible";
    $("emptyState").hidden = true;

    $("imageInfo").textContent =
        `${width} × ${height} px`;

    [
        "downloadBtn",
        "resetBtn",
        "compareBtn"
    ].forEach(id => {
        $(id).disabled = false;
    });

    if ($("removeBgBtn")) {
        $("removeBgBtn").disabled = false;
    }
}  
function getCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();

    return {
        x: (event.clientX - rect.left) * canvas.width / rect.width,
        y: (event.clientY - rect.top) * canvas.height / rect.height
    };
}
function updateCropSelection(point) {
    selection = {
        x: Math.min(cropStart.x, point.x),
        y: Math.min(cropStart.y, point.y),
        width: Math.abs(point.x - cropStart.x),
        height: Math.abs(point.y - cropStart.y)
    };

    render();

    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);

    ctx.strokeRect(
        selection.x,
        selection.y,
        selection.width,
        selection.height
    );

    ctx.restore();
}

canvas.addEventListener("pointerdown", event => {
    if (!cropping || !state.image) return;

    event.preventDefault();

    cropStart = getCanvasPoint(event);
    canvas.setPointerCapture(event.pointerId);

    updateCropSelection(cropStart);
});

canvas.addEventListener("pointermove", event => {
    if (!cropping || !cropStart) return;

    updateCropSelection(getCanvasPoint(event));
});

canvas.addEventListener("pointerup", event => {
    if (!cropping || !cropStart) return;

    updateCropSelection(getCanvasPoint(event));
    $("cropBox").hidden = false;
    cropStart = null;

    if (selection.width < 5 || selection.height < 5) {
        selection = null;
        $("cropBox").hidden = true;
        render();
        $("applyCrop").disabled = true;
        return;
    }

    $("applyCrop").disabled = false;
    toast("Crop area selected. Click Apply selected crop.");
});

// AUTO RESIZE ON OUTPUT SIZE CHANGE

const outputSizeSelect = $("cropOutputSize");

if (outputSizeSelect) {
    outputSizeSelect.addEventListener("change", () => {
        if (!needImage()) return;

        const selectedSize = outputSizeSelect.value;

        let targetWidth;
        let targetHeight;

        if (selectedSize === "original") {
            targetWidth = state.image.naturalWidth;
            targetHeight = state.image.naturalHeight;
        } else {
            [targetWidth, targetHeight] = selectedSize
                .split("x")
                .map(Number);
        }

        if (!targetWidth || !targetHeight) return;

        // Full photo ko target size ke andar fit karo
        const outputCanvas = document.createElement("canvas");
        outputCanvas.width = targetWidth;
        outputCanvas.height = targetHeight;

        const outputCtx = outputCanvas.getContext("2d");
        outputCtx.fillStyle = "#ffffff";
outputCtx.fillRect(0, 0, targetWidth, targetHeight);

       outputCtx.drawImage(
    canvas,
    0, 0, canvas.width, canvas.height,
    0, 0, targetWidth, targetHeight
);

        const resizedImage = new Image();

        resizedImage.onload = () => {
            state.image = resizedImage;
            state.width = targetWidth;
            state.height = targetHeight;

            state.rotation = 0;
            state.flipH = false;
            state.flipV = false;
            state.eraserStrokes = [];

            updateControls();
            render();
            saveHistory();

            toast(`Output size: ${targetWidth} × ${targetHeight}`);
        };

        resizedImage.src = outputCanvas.toDataURL("image/png");
    });
}
   // APPLY CROP

const applyCropBtn = $("applyCrop");

if (applyCropBtn) {
    applyCropBtn.onclick = () => {
        if (!needImage() || !selection) {
            toast("Please select a crop area first.");
            return;
        }

        const x = Math.round(selection.x);
        const y = Math.round(selection.y);
        const width = Math.round(selection.width);
        const height = Math.round(selection.height);

        if (width < 5 || height < 5) return;

        render();

        // GET OUTPUT SIZE
        const outputSize = $("cropOutputSize").value;

        let outputWidth = width;
        let outputHeight = height;

        if (outputSize !== "original") {
            const dimensions = outputSize.split("x").map(Number);

            outputWidth = dimensions[0];
            outputHeight = dimensions[1];
        }

        // CREATE OUTPUT CANVAS
        const cropCanvas = document.createElement("canvas");

        cropCanvas.width = outputWidth;
        cropCanvas.height = outputHeight;

        const cropCtx = cropCanvas.getContext("2d");

        cropCtx.drawImage(
            canvas,
            x, y, width, height,
            0, 0, outputWidth, outputHeight
        );

        const croppedImage = new Image();

        croppedImage.onload = () => {
            state.image = croppedImage;
            state.width = outputWidth;
            state.height = outputHeight;

            state.rotation = 0;
            state.flipH = false;
            state.flipV = false;
            state.eraserStrokes = [];

            cancelCrop();
            updateControls();
            render();
            saveHistory();

            toast(
                `Crop applied: ${outputWidth} × ${outputHeight}`
            );
        };

        croppedImage.src = cropCanvas.toDataURL("image/png");
    };
}

    // -------------------------
    // BASIC IMAGE ENHANCE
    // -------------------------

    const enhanceBtn = $("enhanceBtn");

    if (enhanceBtn) {
        enhanceBtn.addEventListener("click", () => {
            if (!needImage()) return;

            state.brightness = 105;
            state.contrast = 110;
            state.saturation = 110;
            state.blur = 0;

            updateControls();
            render();
            saveHistory();

            toast("Image enhancement applied.");
        });
    }
    // ==========================================
// PART 4/5 - AI BACKGROUND REMOVAL
// ==========================================

let aiSegmenterPromise = null;

async function getAISegmenter() {
    if (aiSegmenterPromise) {
        return aiSegmenterPromise;
    }

    aiSegmenterPromise = (async () => {
        const visionModule = await import(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs"
);

       const vision = await visionModule.FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm"
);

        const modelAssetPath =
            "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";

        // First try GPU
        try {
            return await visionModule.ImageSegmenter.createFromOptions(
                vision,
                {
                    baseOptions: {
                        modelAssetPath,
                        delegate: "GPU"
                    },
                    runningMode: "IMAGE",
                    outputCategoryMask: true,
                    outputConfidenceMasks: true
                }
            );
        } catch (gpuError) {
            console.warn("GPU unavailable. Trying CPU...", gpuError);
        }

        // CPU fallback
        return await visionModule.ImageSegmenter.createFromOptions(
            vision,
            {
                baseOptions: {
                    modelAssetPath,
                    delegate: "CPU"
                },
                runningMode: "IMAGE",
                outputCategoryMask: true,
                outputConfidenceMasks: true
            }
        );
    })();

    try {
        return await aiSegmenterPromise;
    } catch (error) {
        aiSegmenterPromise = null;
        throw error;
    }
}


// Convert image to transparent PNG
async function createTransparentCutout(image) {
    const segmenter = await getAISegmenter();

    const sourceCanvas = document.createElement("canvas");
    const sourceCtx = sourceCanvas.getContext("2d");

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;

    sourceCanvas.width = width;
    sourceCanvas.height = height;

    sourceCtx.drawImage(image, 0, 0, width, height);

    const result = segmenter.segment(sourceCanvas);

    let maskWidth = 0;
    let maskHeight = 0;
    let maskValues = null;
    let useConfidence = false;

    // Prefer person confidence mask
    if (
    result.confidenceMasks &&
    result.confidenceMasks.length > 0
) {
    const personMask =
        result.confidenceMasks.length > 1
            ? result.confidenceMasks[1]
            : result.confidenceMasks[0];

    maskWidth = personMask.width;
    maskHeight = personMask.height;
    maskValues = personMask.getAsFloat32Array();

    useConfidence = true;
}
    // Fallback to category mask
    if (!maskValues && result.categoryMask) {
        maskWidth = result.categoryMask.width;
        maskHeight = result.categoryMask.height;
        maskValues = result.categoryMask.getAsUint8Array();
    }

    if (!maskValues) {
        result.close?.();
        throw new Error("AI could not create a person mask.");
    }

    const maskCanvas = document.createElement("canvas");
    const maskCtx = maskCanvas.getContext("2d");

    maskCanvas.width = maskWidth;
    maskCanvas.height = maskHeight;

    const maskImageData = maskCtx.createImageData(
        maskWidth,
        maskHeight
    );

    for (let i = 0; i < maskValues.length; i++) {
        let alpha;

        if (useConfidence) {
            // Smooth edges using confidence values
            const confidence = maskValues[i];

            const lower = 0.42;
const upper = 0.72;

const value = Math.max(
    0,
    Math.min(1, (confidence - lower) / (upper - lower))
);

const smoothValue = value * value * (3 - 2 * value);

alpha = smoothValue * 255;
        } else {
            // Category 1 represents the person
            alpha = maskValues[i] === 1 ? 255 : 0;
        }

        const pixel = i * 4;

        maskImageData.data[pixel] = 255;
        maskImageData.data[pixel + 1] = 255;
        maskImageData.data[pixel + 2] = 255;
        maskImageData.data[pixel + 3] = alpha;
    }

    maskCtx.putImageData(maskImageData, 0, 0);

    // Create final transparent image
    const outputCanvas = document.createElement("canvas");

    outputCanvas.width = width;
    outputCanvas.height = height;

    const outputCtx = outputCanvas.getContext("2d");

    outputCtx.drawImage(sourceCanvas, 0, 0);

    outputCtx.globalCompositeOperation = "destination-in";

    outputCtx.drawImage(
        maskCanvas,
        0,
        0,
        width,
        height
    );

    outputCtx.globalCompositeOperation = "source-over";

    result.close?.();

    return outputCanvas.toDataURL("image/png");
}

// CREATE AI BACKGROUND BLUR
async function createBackgroundBlur(image, blurAmount) {
    const segmenter = await getAISegmenter();

    const width = image.naturalWidth;
    const height = image.naturalHeight;

    const sourceCanvas = document.createElement("canvas");
    sourceCanvas.width = width;
    sourceCanvas.height = height;

    const sourceCtx = sourceCanvas.getContext("2d");
    sourceCtx.drawImage(image, 0, 0, width, height);

    const result = segmenter.segment(sourceCanvas);

    const personMask = result.confidenceMasks[1] ||
                       result.confidenceMasks[0];

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = personMask.width;
    maskCanvas.height = personMask.height;

    const maskCtx = maskCanvas.getContext("2d");
    const values = personMask.getAsFloat32Array();

    const maskData = maskCtx.createImageData(
        maskCanvas.width,
        maskCanvas.height
    );

    for (let i = 0; i < values.length; i++) {
        const alpha = Math.max(
            0,
            Math.min(255, (values[i] - 0.42) / 0.30 * 255)
        );

        const p = i * 4;
        maskData.data[p] = 255;
        maskData.data[p + 1] = 255;
        maskData.data[p + 2] = 255;
        maskData.data[p + 3] = alpha;
    }

    maskCtx.putImageData(maskData, 0, 0);

    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;

    const ctxOut = output.getContext("2d");

    // Blurred background
    ctxOut.filter = `blur(${blurAmount * 3}px)`;
    ctxOut.drawImage(
        sourceCanvas,
        -blurAmount * 2,
        -blurAmount * 2,
        width + blurAmount * 4,
        height + blurAmount * 4
    );

    ctxOut.filter = "none";

    // Keep person clear
    ctxOut.globalCompositeOperation = "destination-out";
    ctxOut.drawImage(maskCanvas, 0, 0, width, height);

    ctxOut.globalCompositeOperation = "destination-over";
    ctxOut.drawImage(sourceCanvas, 0, 0);

    result.close?.();

    return output.toDataURL("image/png");
}

        state.contrast = 100;
        state.saturation = 100;
        state.blur = 0;

        // Reset common transformation properties
        if ("rotation" in state) state.rotation = 0;
        if ("rotate" in state) state.rotate = 0;
        if ("flipH" in state) state.flipH = false;
        if ("flipV" in state) state.flipV = false;

        // Reset background settings if available
        if ("backgroundColor" in state) {
            state.backgroundColor = "transparent";
        }

        if ("backgroundImage" in state) {
            state.backgroundImage = null;
        }// AI Background Removal button
const removeBgBtn = $("removeBgBtn");

if (removeBgBtn) {
    console.log("Background Removal button connected!");
    removeBgBtn.addEventListener("click", async () => {

        if (!needImage()) return;

        const originalText = removeBgBtn.textContent;

        try {
            removeBgBtn.disabled = true;
            removeBgBtn.textContent = "AI Processing...";

            toast("AI background removal started. Please wait...");

            const transparentImageData =
                await createTransparentCutout(state.image);

            const newImage = new Image();

            await new Promise((resolve, reject) => {
                newImage.onload = resolve;
                newImage.onerror = reject;
                newImage.src = transparentImageData;
            });

            // Replace current image with transparent cutout
            state.image = newImage;
            state.width = newImage.naturalWidth;
            state.height = newImage.naturalHeight;

            // Refresh editor
            render();
            saveHistory();

            toast("Background removed successfully!");

        } catch (error) {
            console.error("AI Background Removal Error:", error);

            toast(
                "AI background removal failed. Check internet and try again."
            );

        } finally {
            removeBgBtn.disabled = false;
            removeBgBtn.textContent = originalText;
        }
    });
}
// ==========================================
// PART 5/5 - RESET, DOWNLOAD & FINAL SETUP
// ==========================================


// RESET IMAGE ADJUSTMENTS
const resetBtn = $("resetBtn");

if (resetBtn) {
    resetBtn.addEventListener("click", () => {
        if (!needImage()) return;

        state.brightness = 100;

        // Reset adjustment controls
        const defaults = {
            brightness: 100,
            contrast: 100,
            saturation: 100,
            blur: 0
        };

        Object.entries(defaults).forEach(([key, value]) => {
            const input = $(key);
            if (input) input.value = value;
        });

        updateControls();
        render();
        saveHistory();

        toast("Adjustments reset successfully!");
    });
}


// DOWNLOAD IMAGE
const downloadBtn = $("downloadBtn");

if (downloadBtn) {
    downloadBtn.addEventListener("click", () => {
        if (!needImage()) return;

        try {
            canvas.toBlob((blob) => {
                if (!blob) {
                    toast("Unable to export image.");
                    return;
                }

                const url = URL.createObjectURL(blob);

                const link = document.createElement("a");
                link.href = url;
                link.download = "PhotoStudio-AI-Edited.png";

                document.body.appendChild(link);
                link.click();
                link.remove();

                setTimeout(() => {
                    URL.revokeObjectURL(url);
                }, 1000);

                toast("Image downloaded successfully!");

            }, "image/png");

        } catch (error) {
            console.error("Download Error:", error);
            toast("Image download failed.");
        }
    });
}


// EXPORT BUTTON (OPTIONAL)
const exportBtn = $("exportBtn");

if (exportBtn && exportBtn !== downloadBtn) {
    exportBtn.addEventListener("click", () => {
        if (downloadBtn) {
            downloadBtn.click();
        } else {
            toast("Download button is not available.");
        }
    });
}


// INITIAL EDITOR SETUP
updateControls();

if (canvas) {
    canvas.style.maxWidth = "100%";
    canvas.style.height = "auto";
}


// KEYBOARD SHORTCUTS
document.addEventListener("keydown", (event) => {

    const target = event.target;

    if (
        target &&
        (
            target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable
        )
    ) {
        return;
    }

    // Ctrl + Z = Undo
    if (event.ctrlKey && event.key.toLowerCase() === "z") {
        event.preventDefault();

        if (typeof undo === "function") {
            undo();
        }
    }

    // Ctrl + Y = Redo
    if (event.ctrlKey && event.key.toLowerCase() === "y") {
        event.preventDefault();

        if (typeof redo === "function") {
            redo();
        }
    }
});


// ==========================================
// END OF PHOTOSTUDIO AI SCRIPT
// ==========================================
// AI BACKGROUND BLUR CONTROLS

const backgroundBlurBtn = $("backgroundBlurBtn");
const backgroundBlurSlider = $("backgroundBlur");
const backgroundBlurVal = $("backgroundBlurVal");
const resetBackgroundBlur = $("resetBackgroundBlur");

let originalBlurImage = null;

if (backgroundBlurSlider) {
    backgroundBlurSlider.addEventListener("input", () => {
        backgroundBlurVal.textContent =
            backgroundBlurSlider.value + "px";
    });
}

if (backgroundBlurBtn) {
    backgroundBlurBtn.addEventListener("click", async () => {
        if (!needImage()) return;

        try {
            backgroundBlurBtn.disabled = true;
            backgroundBlurBtn.textContent = "Processing...";

            if (!originalBlurImage) {
                originalBlurImage = state.image;
            }

            const blurredData = await createBackgroundBlur(
                originalBlurImage,
                Number(backgroundBlurSlider.value)
            );

            const blurredImage = new Image();

            await new Promise((resolve, reject) => {
                blurredImage.onload = resolve;
                blurredImage.onerror = reject;
                blurredImage.src = blurredData;
            });

            state.image = blurredImage;
            state.width = blurredImage.naturalWidth;
            state.height = blurredImage.naturalHeight;

            render();
            saveHistory();

            toast("Background blur applied!");

        } catch (error) {
            console.error(error);
            toast("Background blur failed. Check Console.");
        } finally {
            backgroundBlurBtn.disabled = false;
            backgroundBlurBtn.textContent = "✨ Blur Background";
        }
    });
}

if (resetBackgroundBlur) {
    resetBackgroundBlur.addEventListener("click", () => {
        if (!originalBlurImage) return;

        state.image = originalBlurImage;
        state.width = originalBlurImage.naturalWidth;
        state.height = originalBlurImage.naturalHeight;

        render();
        saveHistory();

        toast("Original photo restored.");
    });
}
})();