const images = [];
let currentIndex = -1;
let currentZoom = 1;

const fileInput = document.getElementById('fileInput');
const maxWidthInput = document.getElementById('maxWidth');
const maxHeightInput = document.getElementById('maxHeight');
const selectedInfo = document.getElementById('selectedInfo');
const previewHint = document.getElementById('previewHint');

fileInput.addEventListener('change', async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    for (const file of files) {
        try {
            if (isTextOrJsonFile(file)) {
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

function addImageItem(name, imageData) {
    images.push({
        id: `${Date.now()}-${Math.random()}`,
        name,
        width: imageData.width,
        height: imageData.height,
        data: imageData,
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
        meta.textContent = `${item.name} · ${item.width}×${item.height}`;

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
    setZoom(currentZoom);
    previewHint.style.display = 'none';
}

function drawPlaceholder() {
    const canvas = document.getElementById('previewCanvas');
    canvas.width = 1;
    canvas.height = 1;
    canvas.getContext('2d').clearRect(0, 0, 1, 1);
    previewHint.style.display = 'block';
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

async function convertToText() {
    if (currentIndex < 0) {
        alert('변환할 이미지를 선택해주세요.');
        return;
    }

    const item = images[currentIndex];
    const payload = buildPalettePayload(item);
    const text = JSON.stringify(payload);
    const filename = item.name.replace(/\.\w+$/, '') + '.px.json';
    downloadText(text, filename, 'application/json');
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

    addImageItem(file.name.replace(/\.px\.json$/i, ''), imageData);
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
        return;
    }

    const item = images[currentIndex];
    selectedInfo.textContent = `선택됨: ${item.name} · ${item.width}×${item.height}`;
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

drawPlaceholder();
renderImageList();
