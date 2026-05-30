const images = [];
let currentIndex = -1;
let currentZoom = 1;
let isPaintMode = false;
let isPainting = false;
let isEyedropperMode = false;
let currentBrushColor = '#000000';
let activePointerId = null;

const fileInput = document.getElementById('fileInput');
const maxWidthInput = document.getElementById('maxWidth');
const maxHeightInput = document.getElementById('maxHeight');
const selectedInfo = document.getElementById('selectedInfo');
const previewHint = document.getElementById('previewHint');
const previewMeta = document.getElementById('previewMeta');
const previewCanvas = document.getElementById('previewCanvas');
const pointerCanvas = document.getElementById('pointerCanvas');
const paintModeBtn = document.getElementById('paintModeBtn');
const eyedropperBtn = document.getElementById('eyedropperBtn');
const colorPicker = document.getElementById('colorPicker');

fileInput.addEventListener('change', async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    for (const file of files) {
        try {
            if (isBinaryFile(file)) {
                await loadBinaryFile(file);
            } else if (isTextOrJsonFile(file)) {
                await loadTextFile(file);
            } else {
                await loadImageFile(file);
            }
        } catch (error) {
            console.error(error);
            alert(`파일을 처리하는 중 오류가 발생했습니다: ${file.name}`);
        }
    }

    event.target.value = '';
    renderImageList();

    if (currentIndex < 0 && images.length > 0) {
        selectImage(images.length - 1);
    }
});

function isTextOrJsonFile(file) {
    return /\.(txt|json)$/i.test(file.name) || file.type === 'application/json' || file.type === 'text/plain';
}

function isBinaryFile(file) {
    return /\.pxbin$/i.test(file.name) || file.type === 'application/octet-stream';
}

async function loadImageFile(file) {
    if (/\.gif$/i.test(file.name) || file.type === 'image/gif') {
        await loadGifFile(file);
        return;
    }

    const dataUrl = await readFileAsDataURL(file);
    const image = await createImage(dataUrl);
    const imageData = resizeAndDrawImage(image);
    addImageItem(file.name, imageData);
}

async function loadGifFile(file) {
    if (!window.gifuct) {
        alert('GIF 분석 라이브러리를 불러오지 못했습니다. 일반 이미지로만 처리합니다.');
        await loadImageFile(file);
        return;
    }

    const buffer = await readFileAsArrayBuffer(file);
    const gif = window.gifuct.parseGIF(buffer);
    const frames = window.gifuct.decompressFrames(gif, true);

    if (!frames || !frames.length) {
        alert('GIF를 분석할 수 없었습니다. 일반 이미지로 처리합니다.');
        await loadImageFile(file);
        return;
    }

    frames.forEach((frame, index) => {
        const width = frame.dims.width;
        const height = frame.dims.height;
        const imageData = new ImageData(new Uint8ClampedArray(frame.patch), width, height);
        addImageItem(`${file.name} (frame ${index + 1})`, imageData);
    });
}

function addImageItem(name, imageData, sourceType = 'image') {
    images.push({
        id: `${Date.now()}-${Math.random()}`,
        name,
        width: imageData.width,
        height: imageData.height,
        data: imageData,
        sourceType,
    });
}

function renderImageList() {
    const list = document.getElementById('imageList');
    list.innerHTML = '';
    document.getElementById('imageCount').textContent = `(${images.length})`;

    if (!images.length) {
        list.innerHTML = '<div class="empty">이미지를 업로드하거나 텍스트 파일을 불러오면 목록에 표시됩니다.</div>';
        updateSelectedInfo();
        drawPlaceholder();
        return;
    }

    images.forEach((item, index) => {
        const itemEl = document.createElement('div');
        itemEl.className = `list-item${index === currentIndex ? ' active' : ''}`;
        itemEl.onclick = () => selectImage(index);

        const thumbImg = document.createElement('img');
        thumbImg.className = 'thumb';
        thumbImg.src = createThumbnailDataUrl(item);
        thumbImg.alt = item.name;

        const meta = document.createElement('div');
        meta.className = 'list-meta';
        const typeLabel = item.sourceType === 'binary' ? '바이너리' : item.sourceType === 'text' ? '텍스트' : '이미지';
        meta.textContent = `${item.name} · ${item.width}×${item.height} · ${typeLabel}`;

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'delete-button';
        deleteButton.textContent = '삭제';
        deleteButton.onclick = (event) => {
            event.stopPropagation();
            deleteImage(index);
        };

        itemEl.appendChild(deleteButton);
        itemEl.appendChild(thumbImg);
        itemEl.appendChild(meta);
        list.appendChild(itemEl);
    });
}

function createThumbnailDataUrl(item) {
    const canvas = document.createElement('canvas');
    canvas.width = item.width;
    canvas.height = item.height;
    const ctx = canvas.getContext('2d');
    ctx.putImageData(item.data, 0, 0);
    return canvas.toDataURL();
}

function selectImage(index) {
    if (index < 0 || index >= images.length) {
        currentIndex = -1;
        updateSelectedInfo();
        drawPlaceholder();
        return;
    }

    currentIndex = index;
    renderImageList();
    drawPreview();
    updateSelectedInfo();
}

function drawPreview() {
    const canvas = document.getElementById('previewCanvas');
    if (currentIndex < 0) {
        drawPlaceholder();
        return;
    }

    const item = images[currentIndex];
    canvas.width = item.width;
    canvas.height = item.height;
    canvas.getContext('2d').putImageData(item.data, 0, 0);
    adjustZoomForFit(item);
    previewHint.style.display = 'none';
}

function adjustZoomForFit(item) {
    const area = document.getElementById('previewArea');
    const ratioW = area.clientWidth / item.width;
    const ratioH = area.clientHeight / item.height;
    const fitZoom = Math.min(ratioW, ratioH, 1);
    if (fitZoom < currentZoom || currentZoom === 1) {
        currentZoom = fitZoom;
    }
    setZoom(currentZoom);
}

function drawPlaceholder() {
    const canvas = document.getElementById('previewCanvas');
    canvas.width = 1;
    canvas.height = 1;
    canvas.getContext('2d').clearRect(0, 0, 1, 1);
    previewHint.style.display = 'block';
    previewMeta.style.display = 'none';
    canvas.style.width = 'auto';
    canvas.style.height = 'auto';
    document.getElementById('zoomLevel').textContent = '1x';
}

function setZoom(zoom) {
    currentZoom = zoom;
    const canvas = document.getElementById('previewCanvas');
    canvas.style.width = (canvas.width * zoom) + 'px';
    canvas.style.height = (canvas.height * zoom) + 'px';
    document.getElementById('zoomLevel').textContent = `${zoom}x`;
}

function fitToScreen() {
    if (currentIndex < 0) return;

    const area = document.getElementById('previewArea');
    const canvas = document.getElementById('previewCanvas');
    const item = images[currentIndex];

    const ratioW = area.clientWidth / item.width;
    const ratioH = area.clientHeight / item.height;
    const zoom = Math.min(ratioW, ratioH) * 0.95;

    currentZoom = zoom;
    canvas.style.width = (item.width * zoom) + 'px';
    canvas.style.height = (item.height * zoom) + 'px';
    document.getElementById('zoomLevel').textContent = `${zoom.toFixed(2)}x`;
}

function togglePaintMode() {
    isPaintMode = !isPaintMode;
    paintModeBtn.textContent = isPaintMode ? '그리기 모드 ON' : '그리기 모드 OFF';
    previewCanvas.style.cursor = isPaintMode ? 'crosshair' : 'default';
    isEyedropperMode = false;
    eyedropperBtn.textContent = '스포이드 OFF';
    updatePointerCanvas();
    if (!isPaintMode) {
        isPainting = false;
        pointerCanvas.style.display = 'none';
    }
}

function toggleEyedropperMode() {
    if (!isPaintMode) return;
    isEyedropperMode = !isEyedropperMode;
    eyedropperBtn.textContent = isEyedropperMode ? '스포이드 ON' : '스포이드 OFF';
    previewCanvas.style.cursor = isEyedropperMode ? 'grab' : 'crosshair';
    updatePointerCanvas();
}

function updatePointerCanvas() {
    if (currentIndex < 0) return;
    const item = images[currentIndex];
    if (isPaintMode && !isEyedropperMode) {
        const area = document.getElementById('previewArea');
        pointerCanvas.width = area.clientWidth;
        pointerCanvas.height = area.clientHeight;
        pointerCanvas.style.display = 'block';
    } else {
        pointerCanvas.style.display = 'none';
    }
}

function drawPointerRect(canvasX, canvasY) {
    if (!isPaintMode || isEyedropperMode || currentIndex < 0) return;
    
    const canvas = document.getElementById('previewCanvas');
    const rect = canvas.getBoundingClientRect();
    const area = document.getElementById('previewArea');
    
    const ctx = pointerCanvas.getContext('2d');
    ctx.clearRect(0, 0, pointerCanvas.width, pointerCanvas.height);
    
    const pixelW = rect.width / canvas.width;
    const pixelH = rect.height / canvas.height;
    
    const drawX = canvasX * pixelW;
    const drawY = canvasY * pixelH;
    
    ctx.strokeStyle = '#00ffcc';
    ctx.lineWidth = 1;
    ctx.strokeRect(drawX - 0.5, drawY - 0.5, pixelW + 1, pixelH + 1);
    
    ctx.fillStyle = 'rgba(0, 255, 204, 0.1)';
    ctx.fillRect(drawX, drawY, pixelW, pixelH);
}

function getCanvasCoordinates(event) {
    const rect = previewCanvas.getBoundingClientRect();
    const cssX = event.clientX - rect.left;
    const cssY = event.clientY - rect.top;
    const scaleX = previewCanvas.width / rect.width;
    const scaleY = previewCanvas.height / rect.height;
    const x = Math.floor(cssX * scaleX);
    const y = Math.floor(cssY * scaleY);
    return { x, y };
}

function paintAtEvent(event) {
    if (!isPaintMode || currentIndex < 0) return;
    const { x, y } = getCanvasCoordinates(event);
    if (x < 0 || y < 0 || x >= previewCanvas.width || y >= previewCanvas.height) return;
    
    if (isEyedropperMode) {
        pickColor(x, y);
    } else {
        paintPixel(x, y);
    }
}

function pickColor(x, y) {
    const item = images[currentIndex];
    const index = (y * item.width + x) * 4;
    const r = item.data.data[index];
    const g = item.data.data[index + 1];
    const b = item.data.data[index + 2];
    const hex = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
    currentBrushColor = hex;
    colorPicker.value = hex;
}

function paintPixel(x, y) {
    if (currentIndex < 0) return;
    const item = images[currentIndex];
    const color = hexToRgba(currentBrushColor);
    const index = (y * item.width + x) * 4;
    item.data.data[index] = color.r;
    item.data.data[index + 1] = color.g;
    item.data.data[index + 2] = color.b;
    item.data.data[index + 3] = color.a;

    // Draw only the modified pixel to the preview canvas to avoid
    // re-rendering the entire image (which previously triggered zoom resets).
    const ctx = previewCanvas.getContext('2d');
    ctx.fillStyle = `rgba(${color.r},${color.g},${color.b},${(color.a / 255).toFixed(3)})`;
    ctx.fillRect(x, y, 1, 1);
}

function hexToRgba(hex) {
    const normalized = hex.replace('#', '');
    return {
        r: parseInt(normalized.slice(0, 2), 16),
        g: parseInt(normalized.slice(2, 4), 16),
        b: parseInt(normalized.slice(4, 6), 16),
        a: 255,
    };
}

function handleCanvasPointerDown(event) {
    if (!isPaintMode) return;
    isPainting = true;
    activePointerId = event.pointerId ?? null;
    try {
        if (activePointerId != null && previewCanvas.setPointerCapture) {
            previewCanvas.setPointerCapture(activePointerId);
        }
    } catch (e) {
        // ignore
    }
    paintAtEvent(event);
}

function handleCanvasPointerMove(event) {
    if (!isPaintMode) return;
    if (isPainting) {
        paintAtEvent(event);
    }
    if (!isEyedropperMode && currentIndex >= 0) {
        const { x, y } = getCanvasCoordinates(event);
        if (x >= 0 && y >= 0 && x < previewCanvas.width && y < previewCanvas.height) {
            drawPointerRect(x, y);
        } else {
            pointerCanvas.getContext('2d').clearRect(0, 0, pointerCanvas.width, pointerCanvas.height);
        }
    }
}

function handlePointerCanvasMove(event) {
    if (!isPaintMode || isEyedropperMode || currentIndex < 0) return;
    const canvas = document.getElementById('previewCanvas');
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (canvas.width / rect.width);
    const y = (event.clientY - rect.top) * (canvas.height / rect.height);
    if (x >= 0 && y >= 0 && x < canvas.width && y < canvas.height) {
        drawPointerRect(Math.floor(x), Math.floor(y));
    } else {
        pointerCanvas.getContext('2d').clearRect(0, 0, pointerCanvas.width, pointerCanvas.height);
    }
}

function handlePointerUp() {
    isPainting = false;
    try {
        if (activePointerId != null && previewCanvas.releasePointerCapture) {
            previewCanvas.releasePointerCapture(activePointerId);
        }
    } catch (e) {
        // ignore
    }
    activePointerId = null;
}

async function convertToBinary() {
    if (currentIndex < 0) {
        alert('변환할 이미지를 선택해주세요.');
        return;
    }

    const item = images[currentIndex];
    const buffer = buildBinaryBuffer(item);
    const filename = item.name.replace(/\.\w+$/, '') + '.pxbin';
    downloadBinary(buffer, filename);
}

function buildBinaryBuffer(item) {
    const width = item.width;
    const height = item.height;
    const data = item.data.data;
    const { palette, pixels, raw } = buildPalette(data);
    const usePalette = palette.length > 0 && palette.length <= 255;

    const headerSize = 4 + 1 + 2 + 2 + 1;
    const paletteSize = usePalette ? palette.length * 4 : 0;
    const pixelSize = usePalette ? width * height : raw.length;
    const buffer = new ArrayBuffer(headerSize + paletteSize + pixelSize);
    const view = new DataView(buffer);

    let offset = 0;
    view.setUint8(offset++, 0x50);
    view.setUint8(offset++, 0x58);
    view.setUint8(offset++, 0x42);
    view.setUint8(offset++, 0x4e);
    view.setUint8(offset++, 1);
    view.setUint16(offset, width, true);
    offset += 2;
    view.setUint16(offset, height, true);
    offset += 2;
    view.setUint8(offset++, usePalette ? palette.length : 0);

    if (usePalette) {
        for (const color of palette) {
            view.setUint8(offset++, color[0]);
            view.setUint8(offset++, color[1]);
            view.setUint8(offset++, color[2]);
            view.setUint8(offset++, color[3]);
        }
        for (const index of pixels) {
            view.setUint8(offset++, index);
        }
    } else {
        new Uint8Array(buffer, offset).set(raw);
    }

    return buffer;
}

function buildPalette(data, maxColors = 256) {
    const colorFreq = new Map();
    
    // 색상 빈도 수집
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];
        const key = `${r},${g},${b},${a}`;
        colorFreq.set(key, (colorFreq.get(key) || 0) + 1);
    }

    // 색상이 maxColors 이하면 그대로 사용
    if (colorFreq.size <= maxColors) {
        const palette = Array.from(colorFreq.keys()).map(key => {
            const [r, g, b, a] = key.split(',').map(Number);
            return [r, g, b, a];
        });
        const paletteMap = new Map();
        palette.forEach((color, index) => {
            paletteMap.set(`${color[0]},${color[1]},${color[2]},${color[3]}`, index);
        });
        
        const pixels = [];
        const raw = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i += 4) {
            const key = `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`;
            pixels.push(paletteMap.get(key));
            raw.set([data[i], data[i + 1], data[i + 2], data[i + 3]], i);
        }
        return { palette, pixels, raw };
    }

    // 색상 양자화: 빈도가 높은 maxColors개만 유지
    const sortedColors = Array.from(colorFreq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, maxColors)
        .map(([key]) => key.split(',').map(Number));

    const palette = sortedColors.map(([r, g, b, a]) => [r, g, b, a]);
    
    // 모든 색상을 팔레트의 가장 가까운 색상으로 매핑
    const colorMap = new Map();
    for (const [colorKey, freq] of colorFreq.entries()) {
        if (colorMap.has(colorKey)) continue;
        const [r, g, b, a] = colorKey.split(',').map(Number);
        const closestIndex = findClosestColor(palette, [r, g, b, a]);
        colorMap.set(colorKey, closestIndex);
    }

    const paletteMap = new Map();
    palette.forEach((color, index) => {
        paletteMap.set(`${color[0]},${color[1]},${color[2]},${color[3]}`, index);
    });

    const pixels = [];
    const raw = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 4) {
        const key = `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`;
        const mappedIndex = colorMap.get(key);
        pixels.push(mappedIndex);
        const [r, g, b, a] = palette[mappedIndex];
        raw.set([r, g, b, a], i);
    }
    
    return { palette, pixels, raw };
}

function findClosestColor(palette, [r, g, b, a]) {
    let minDist = Infinity;
    let closestIndex = 0;
    for (let i = 0; i < palette.length; i++) {
        const [pr, pg, pb, pa] = palette[i];
        const dist = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2 + (a - pa) ** 2;
        if (dist < minDist) {
            minDist = dist;
            closestIndex = i;
        }
    }
    return closestIndex;
}

function downloadBinary(buffer, filename) {
    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
}

async function loadBinaryFile(file) {
    const buffer = await readFileAsArrayBuffer(file);
    const view = new DataView(buffer);
    const signature = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));

    if (signature !== 'PXBN') {
        throw new Error('지원되지 않는 바이너리 파일입니다.');
    }

    const version = view.getUint8(4);
    if (version !== 1) {
        throw new Error('지원되지 않는 파일 버전입니다.');
    }

    const width = view.getUint16(5, true);
    const height = view.getUint16(7, true);
    const paletteCount = view.getUint8(9);
    let offset = 10;
    const palette = [];

    for (let i = 0; i < paletteCount; i += 1) {
        palette.push({
            r: view.getUint8(offset++),
            g: view.getUint8(offset++),
            b: view.getUint8(offset++),
            a: view.getUint8(offset++),
        });
    }

    const imageData = new ImageData(width, height);

    if (paletteCount > 0) {
        const pixelCount = width * height;
        for (let i = 0; i < pixelCount; i += 1) {
            const paletteIndex = view.getUint8(offset++);
            const color = palette[paletteIndex];
            const base = i * 4;
            imageData.data[base] = color.r;
            imageData.data[base + 1] = color.g;
            imageData.data[base + 2] = color.b;
            imageData.data[base + 3] = color.a;
        }
    } else {
        const raw = new Uint8Array(buffer, offset);
        imageData.data.set(raw);
    }

    addImageItem(file.name.replace(/\.pxbin$/i, ''), imageData, 'binary');
}

function buildPalettePayload(item) {
    const data = item.data.data;
    const palette = [];
    const paletteMap = new Map();
    const pixels = [];

    for (let i = 0; i < data.length; i += 4) {
        const key = `${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`;
        let index = paletteMap.get(key);
        if (index === undefined) {
            index = palette.length;
            paletteMap.set(key, index);
            palette.push(rgbaToHex(data[i], data[i + 1], data[i + 2], data[i + 3]));
        }
        pixels.push(index);
    }

    return {
        version: 1,
        name: item.name,
        width: item.width,
        height: item.height,
        palette,
        pixels,
    };
}

function rgbaToHex(r, g, b, a) {
    const to2 = (value) => value.toString(16).padStart(2, '0');
    if (a === 255) {
        return `#${to2(r)}${to2(g)}${to2(b)}`;
    }
    return `#${to2(r)}${to2(g)}${to2(b)}${to2(a)}`;
}

function downloadText(text, filename, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
}

async function loadTextFile(file) {
    const text = await file.text();
    let payload;
    try {
        payload = JSON.parse(text);
    } catch {
        payload = null;
    }

    let imageData;
    if (payload && payload.width && payload.height && Array.isArray(payload.palette) && Array.isArray(payload.pixels)) {
        imageData = rebuildImageDataFromPalette(payload);
    } else {
        imageData = parseLegacyTextFile(text);
    }

    addImageItem(file.name.replace(/\.px\.json$/i, ''), imageData, 'text');
}

function rebuildImageDataFromPalette(payload) {
    const { width, height, palette, pixels } = payload;
    const imageData = new ImageData(width, height);
    const data = imageData.data;

    for (let i = 0; i < pixels.length; i += 1) {
        const color = parseHexColor(palette[pixels[i]]);
        const offset = i * 4;
        data[offset] = color.r;
        data[offset + 1] = color.g;
        data[offset + 2] = color.b;
        data[offset + 3] = color.a;
    }

    return imageData;
}

function parseLegacyTextFile(text) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) {
        throw new Error('지원되지 않는 텍스트 파일 형식입니다.');
    }

    const [width, height] = lines[0].split(',').map(Number);
    const values = lines[1].split(',').map(Number);
    if (values.length !== width * height * 4) {
        throw new Error('텍스트 파일의 픽셀 데이터가 올바르지 않습니다.');
    }

    const imageData = new ImageData(width, height);
    imageData.data.set(new Uint8ClampedArray(values));
    return imageData;
}

function parseHexColor(hex) {
    const normalized = hex.replace('#', '');
    const value = parseInt(normalized, 16);

    if (normalized.length === 6) {
        return {
            r: (value >> 16) & 0xff,
            g: (value >> 8) & 0xff,
            b: value & 0xff,
            a: 255,
        };
    }

    return {
        r: (value >> 24) & 0xff,
        g: (value >> 16) & 0xff,
        b: (value >> 8) & 0xff,
        a: value & 0xff,
    };
}

function deleteImage(index) {
    if (index < 0 || index >= images.length) return;
    images.splice(index, 1);
    if (currentIndex === index) {
        currentIndex = -1;
    } else if (currentIndex > index) {
        currentIndex -= 1;
    }
    renderImageList();
    if (images.length > 0) {
        selectImage(Math.min(currentIndex, images.length - 1));
    } else {
        updateSelectedInfo();
        drawPlaceholder();
    }
}

function deleteSelectedImage() {
    deleteImage(currentIndex);
}

function clearAllImages() {
    if (!images.length) return;
    if (!confirm('모든 이미지를 목록에서 삭제하시겠습니까?')) return;
    images.length = 0;
    currentIndex = -1;
    renderImageList();
    updateSelectedInfo();
    drawPlaceholder();
}

function updateSelectedInfo() {
    if (currentIndex < 0 || !images[currentIndex]) {
        selectedInfo.textContent = '업로드 또는 불러오기 후 이미지를 선택하세요.';
        previewMeta.style.display = 'none';
        return;
    }

    const item = images[currentIndex];
    const typeLabel = item.sourceType === 'binary' ? '바이너리' : item.sourceType === 'text' ? '텍스트' : '이미지';
    selectedInfo.textContent = `선택됨: ${item.name} · ${item.width}×${item.height} · ${typeLabel}`;
    previewMeta.textContent = getPreviewMetaText(item, typeLabel);
    previewMeta.style.display = 'block';
}

function getPreviewMetaText(item, typeLabel) {
    if (!item || item.sourceType !== 'image') {
        return `파일 타입: ${typeLabel}`;
    }
    const estimates = estimateSizes(item);
    const paletteInfo = estimates.paletteCount > 256 
        ? `팔레트 색상: ${estimates.paletteCount} → ${estimates.quantizedCount}로 압축`
        : `팔레트 색상: ${estimates.paletteCount}`;
    return `파일 타입: ${typeLabel}\n픽셀 수: ${item.width}×${item.height} = ${item.width * item.height}\n${paletteInfo}\n원시 RGBA 예상: ${formatBytes(estimates.rawBytes)}\n팔레트 바이너리 예상: ${formatBytes(estimates.binaryBytes)}${estimates.usePalette ? '' : ' (팔레트 미사용)'}${estimates.binaryBytes >= estimates.rawBytes ? '\nRAW가 더 작음' : '\n팔레트 바이너리 유리함'}`;
}

function estimateSizes(item) {
    const N = item.width * item.height;
    const rawBytes = 4 * N;
    const { paletteCount, quantizedCount } = buildPaletteInfo(item.data.data);
    const headerSize = 10;
    const binaryBytes = quantizedCount <= 255 ? headerSize + quantizedCount * 4 + N : headerSize + 4 * N;
    return { rawBytes, paletteCount, quantizedCount, binaryBytes, usePalette: quantizedCount <= 255 };
}

function buildPaletteInfo(data) {
    const paletteMap = new Set();
    for (let i = 0; i < data.length; i += 4) {
        paletteMap.add(`${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]}`);
    }
    const uniqueColors = paletteMap.size;
    const quantizedCount = Math.min(uniqueColors, 256);
    return { paletteCount: uniqueColors, quantizedCount };
}

function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
}

function resizeAndDrawImage(image) {
    const { maxWidth, maxHeight } = getMaxDimensions();
    let width = image.width;
    let height = image.height;

    if (maxWidth > 0 || maxHeight > 0) {
        const ratioW = maxWidth > 0 ? maxWidth / width : Infinity;
        const ratioH = maxHeight > 0 ? maxHeight / height : Infinity;
        const ratio = Math.min(ratioW, ratioH, 1);
        if (ratio < 1) {
            width = Math.max(1, Math.floor(width * ratio));
            height = Math.max(1, Math.floor(height * ratio));
        }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
}

function getMaxDimensions() {
    const maxWidth = parseInt(maxWidthInput.value, 10) || 0;
    const maxHeight = parseInt(maxHeightInput.value, 10) || 0;
    return { maxWidth, maxHeight };
}

function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

function createImage(src) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = src;
    });
}

colorPicker.addEventListener('change', (event) => {
    currentBrushColor = event.target.value;
});

// Use pointer events and pointer capture for smoother/continuous painting.
previewCanvas.addEventListener('pointerdown', handleCanvasPointerDown);
previewCanvas.addEventListener('pointermove', handleCanvasPointerMove);
pointerCanvas.addEventListener('mousemove', handlePointerCanvasMove);
pointerCanvas.addEventListener('pointerdown', (event) => {
    if (isPaintMode && !isEyedropperMode) {
        const { x, y } = getCanvasCoordinates(event);
        if (x >= 0 && y >= 0 && x < previewCanvas.width && y < previewCanvas.height) {
            paintPixel(x, y);
        }
    }
});
window.addEventListener('pointerup', handlePointerUp);

// Prevent the preview area from expanding the layout when canvas is larger;
// allow scrolling instead.
const previewAreaEl = document.getElementById('previewArea');
if (previewAreaEl) {
    previewAreaEl.style.overflow = 'auto';
    previewAreaEl.style.minWidth = '0';
}

drawPlaceholder();
renderImageList();
